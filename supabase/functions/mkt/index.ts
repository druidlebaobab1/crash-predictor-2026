// PAIEMENT MAKETOU (Mobile Money + carte, via Moneroo) — la clé API reste ici, côté serveur.
// Le statut est toujours relu chez Maketou avant d'activer un accès (webhook = simple réveil).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-region, x-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const API = "https://api.maketou.net/api/v1/stores/cart";
const SITE = "https://ovofa.com/";
const HOOK = env("SUPABASE_URL") + "/functions/v1/mkt?hook=1";

type Cfg = { key: string; product: string; rate: number; cur: string };
async function cfg(): Promise<Cfg | null> {
  const { data } = await db.from("coffre_cfg").select("v").eq("k", "maketou").maybeSingle();
  const v = data?.v;
  return v?.key && v?.product ? { key: v.key, product: v.product, rate: +v.rate || 600, cur: v.cur || "XOF" } : null;
}
async function cart(c: Cfg, id: string) {
  const r = await fetch(`${API}/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${c.key}` } });
  return { http: r.status, body: await r.json().catch(() => ({})) };
}
// ----- SasPay (Mobile Money) : même règle, on relit toujours le statut chez SasPay -----
const SP = "https://api.saspay.me/api/v1/checkout-sessions/";
async function spKey(): Promise<string> {
  const { data } = await db.from("coffre_cfg").select("v").eq("k", "saspay").maybeSingle();
  return data?.v?.key && data.v.on !== false ? String(data.v.key) : "";
}
async function spSync(id: string) {
  const k = await spKey(); if (!k) return { status: "unknown" };
  const r = await fetch(`${SP}${encodeURIComponent(id.slice(3))}/status/`, { headers: { Authorization: `Bearer ${k}` } });
  const j = await r.json().catch(() => ({}));
  const s = String(j?.data?.status ?? "");
  if (!r.ok || !s) return { status: "unknown", http: r.status };
  if (s === "SUCCESS" || s === "COMPLETED" || s === "PAID") {
    const { data } = await db.rpc("mk_settle", { p_cart: id });
    if (data === "paid") await fbPurchase(id);
    return { status: "completed", settle: data };
  }
  const st = s === "PENDING" ? "waiting_payment" : "payment_failed";
  await db.from("mk_orders").update({ status: st }).eq("cart_id", id).neq("status", "completed");
  return { status: st };
}
// relit le panier (Maketou ou SasPay) et active l'accès une seule fois s'il est payé

const PIXEL = "1170081715850815";
const h256 = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))).map((b) => b.toString(16).padStart(2, "0")).join("");
// Achat réel envoyé à Facebook depuis le serveur (montant exact payé, une seule fois par commande)
async function fbPurchase(cartId: string) {
  try {
    const { data: c } = await db.from("coffre_cfg").select("v").eq("k", "fbcapi").maybeSingle();
    const tok = (c?.v as any)?.token; if (!tok) return;
    const { data: o } = await db.from("mk_orders").select("id,user_id,plan,months,amount_usd,paid_at").eq("cart_id", cartId).maybeSingle();
    if (!o) return;
    const { data: u } = await db.auth.admin.getUserById(o.user_id);
    const em = String(u?.user?.email ?? "").trim().toLowerCase();
    const ud: any = { external_id: [await h256(o.user_id)] }; if (em) ud.em = [await h256(em)];
    const ev = { event_name: "Purchase", event_time: Math.floor(Date.parse(o.paid_at ?? new Date().toISOString()) / 1000), event_id: "mk" + o.id, action_source: "website", event_source_url: "https://ovofa.com/", user_data: ud, custom_data: { value: +o.amount_usd, currency: "USD", content_name: o.plan, num_items: o.months } };
    const r = await fetch(`https://graph.facebook.com/v21.0/${PIXEL}/events?access_token=${encodeURIComponent(tok)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: [ev] }) }).then((x) => x.json()).catch((e) => ({ error: String(e) }));
    await db.from("coffre_cfg").upsert({ k: "fb_last", v: { at: new Date().toISOString(), order: o.id, value: o.amount_usd, r } });
  } catch (_) { /* rien */ }
}
async function sync(c: Cfg | null, id: string) {
  if (id.startsWith("sp:")) return spSync(id);
  if (!c) return { status: "unknown" };
  const { http, body } = await cart(c, id);
  if (http !== 200 || !body?.status) return { status: "unknown", http };
  const st = String(body.status);
  if (st === "completed") {
    const { data } = await db.rpc("mk_settle", { p_cart: id });
    if (data === "paid") await fbPurchase(id);
    return { status: st, settle: data };
  }
  await db.from("mk_orders").update({ status: st }).eq("cart_id", id).neq("status", "completed");
  return { status: st };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  try {
    const body = await req.json().catch(() => ({}));
    // ----- webhook Maketou : on ne croit pas le contenu, on relit le panier -----
    if (["sp", "saspay"].includes(url.searchParams.get("hook") ?? "")) { // réveil SasPay : on relit les sessions en attente des 2 dernières heures
      const { data: L } = await db.from("mk_orders").select("cart_id").like("cart_id", "sp:%").in("status", ["waiting_payment", "payment_failed"])
        .gte("created_at", new Date(Date.now() - 2 * 3600e3).toISOString()).order("id", { ascending: false }).limit(20);
      for (const o of L ?? []) await spSync(o.cart_id);
      return out({ ok: true });
    }
    if (url.searchParams.get("hook")) {
      const c = await cfg();
      if (c && typeof body?.id === "string") {
        const { data: o } = await db.from("mk_orders").select("id").eq("cart_id", body.id).maybeSingle();
        if (o) await sync(c, body.id);
      }
      return out({ ok: true });
    }
    const a = body.a as string;
    if (a === "on") { const c = await cfg(); const k = await spKey(); return out({ on: !!c && !!k, rate: c?.rate, cur: c?.cur, via: "sp" }); }
    if (a === "tick") { // rattrapage : paniers en attente des dernières 48 h
      if (!env("COFFRE_CRON") || req.headers.get("x-cron") !== env("COFFRE_CRON")) return out({ error: "forbidden" }, 403);
      const c = await cfg();
      const { data: L } = await db.from("mk_orders").select("cart_id").in("status", ["waiting_payment", "payment_failed"])
        .gte("created_at", new Date(Date.now() - 48 * 3600e3).toISOString()).not("cart_id", "is", null).order("id", { ascending: false }).limit(20);
      const r = [];
      for (const o of L ?? []) r.push(await sync(c, o.cart_id));
      return out({ checked: r.length, paid: r.filter((x) => x.status === "completed").length });
    }

    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) return out({ error: "auth" }, 401);

    if (a === "checkout") {
      const c = await cfg(), spk = await spKey();
      if (!c || !spk) return out({ error: "Paiement Mobile Money bientôt disponible." }, 503);
      const plan = String(body.plan), months = +body.months;
      if (!["essentiel", "elite"].includes(plan) || ![1, 3, 12].includes(months)) return out({ error: "Formule invalide." }, 400);
      const { data: usd } = await db.rpc("coffre_price", { p_plan: plan, p_months: months });
      const local = Math.ceil((+usd * c.rate) / (c.cur === "XOF" || c.cur === "XAF" ? 5 : 1)) * (c.cur === "XOF" || c.cur === "XAF" ? 5 : 1);
      const { data: pr } = await db.from("profiles").select("pseudo").eq("id", user.id).maybeSingle();
      const ps = String(pr?.pseudo || "Client").replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 40) || "Client";
      const { data: ord, error: oe } = await db.from("mk_orders").insert({ user_id: user.id, plan, months, amount_usd: usd, amount_local: local, currency: c.cur }).select("id").single();
      if (oe) return out({ error: "Commande impossible, réessaie." }, 500);
      // RÈGLE À VIE : l'agrégateur ne reçoit JAMAIS la vraie adresse e-mail du client (seul Supabase l'a).
      const mail = maskEmail(user.email ?? "", ord.id);
      { // SasPay uniquement (Maketou n'est plus utilisé pour les nouveaux paiements)
        const r = await fetch(SP, { method: "POST", headers: { Authorization: `Bearer ${spk}`, "Content-Type": "application/json" }, body: JSON.stringify({
          amount: `${local}.00`, currency: c.cur, description: `OVOFA ${plan === "elite" ? "Elite" : "Essentiel"} · ${months} ${monthWord(String(body.lang ?? ""), months)}`,
          customer_email: mail, customer_name: ps, ...(/^[A-Z]{2}$/.test(String(body.country ?? "")) ? { country: String(body.country) } : {}), return_url: `${SITE}?paid=mk&o=${ord.id}`,
          metadata: { order: String(ord.id), plan, months: String(months) },
        }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j?.data?.checkout_url || !j?.data?.id) {
          await db.from("mk_orders").update({ status: "error" }).eq("id", ord.id);
          return out({ error: "Le service de paiement ne répond pas. Réessaie dans un instant.", code: j?.code ?? r.status }, 502);
        }
        await db.from("mk_orders").update({ cart_id: "sp:" + j.data.id, status: "waiting_payment" }).eq("id", ord.id);
        return out({ url: j.data.checkout_url, amount: local, cur: c.cur });
      }
    }
    if (a === "status") { // au retour du paiement : relit la dernière commande du joueur
      const c = await cfg();
      const { data: o } = await db.from("mk_orders").select("cart_id,status,plan,months").eq("user_id", user.id).not("cart_id", "is", null).order("id", { ascending: false }).limit(1).maybeSingle();
      let st = o?.status ?? "none";
      if (o && o.status !== "completed") st = (await sync(c, o.cart_id)).status;
      const { data: pr } = await db.from("profiles").select("plan,premium_until").eq("id", user.id).single();
      return out({ status: st, plan: o?.plan, months: o?.months, profile: pr });
    }

    // ----- admin -----
    const { data: adm } = await db.from("admins").select("id").eq("id", user.id).maybeSingle();
    if (!adm) return out({ error: "admin" }, 403);
    if (a === "admin_mk") {
      const { data: cur } = await db.from("coffre_cfg").select("v").eq("k", "maketou").maybeSingle();
      const v = cur?.v ?? {};
      if (body.key || body.product || body.rate || body.cur) {
        const n = { ...v };
        if (body.key) n.key = String(body.key).trim();
        if (body.product) n.product = String(body.product).trim();
        if (body.rate) n.rate = +body.rate;
        if (body.cur) n.cur = String(body.cur).trim().toUpperCase().slice(0, 3);
        if (body.key && n.key) { // clé valide ? un panier inexistant répond 404 avec une bonne clé, 401 sinon
          const r = await fetch(`${API}/00000000-0000-0000-0000-000000000000`, { headers: { Authorization: `Bearer ${n.key}` } });
          if (r.status === 401 || r.status === 403) return out({ error: "Clé API refusée par Maketou." });
        }
        n.at = new Date().toISOString();
        await db.from("coffre_cfg").upsert({ k: "maketou", v: n });
        return out(show(n));
      }
      return out(show(v));
    }
    if (a === "admin_mk_sync") { // l'admin relit une commande chez Maketou (paiement fait mais accès pas activé)
      const c = await cfg();
      const { data: o } = await db.from("mk_orders").select("cart_id").eq("id", +body.id).maybeSingle();
      if (!o?.cart_id) return out({ status: "sans panier" });
      return out(await sync(c, o.cart_id));
    }
    if (a === "admin_mk_orders") {
      const { data } = await db.from("mk_orders").select("id,user_id,plan,months,amount_usd,amount_local,currency,status,created_at,paid_at").order("id", { ascending: false }).limit(300);
      return out({ orders: data });
    }
    return out({ error: "action" }, 400);
  } catch (e) {
    return out({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
const show = (v: any) => ({ ok: true, key: !!v.key, end: v.key ? "…" + String(v.key).slice(-4) : "", product: v.product || "", rate: +v.rate || 600, cur: v.cur || "XOF" });

// e-mail masqué : même domaine (@gmail.com…), 3 lettres remplacées au hasard — jamais la vraie adresse
function maskEmail(e: string, id: number) {
  const [l, d] = e.toLowerCase().split("@");
  if (!l || !d) return `client${id}@gmail.com`;
  const c = [...l.replace(/[^a-z0-9._-]/g, "")];
  const pos = c.map((x, i) => (/[a-z]/.test(x) ? i : -1)).filter((i) => i >= 0).sort(() => Math.random() - 0.5).slice(0, 3);
  const A = "abcdefghijklmnopqrstuvwxyz";
  for (const i of pos) { let x; do x = A[Math.floor(Math.random() * 26)]; while (x === c[i]); c[i] = x; }
  const m = c.join("");
  return `${m === l ? `${m}${id}` : m}@${d}`;
}

// « mois » dans la langue du téléphone du client (la page SasPay se traduit seule, pas notre description)
function monthWord(l: string, n: number) {
  const k = l.slice(0, 2).toLowerCase(), one = n === 1;
  const W: Record<string, [string, string]> = { fr: ["mois", "mois"], en: ["month", "months"], es: ["mes", "meses"], pt: ["mês", "meses"], de: ["Monat", "Monate"], it: ["mese", "mesi"], ru: ["мес.", "мес."], tr: ["ay", "ay"], zh: ["个月", "个月"], hi: ["महीना", "महीने"] };
  const w = W[k] ?? W.en; return one ? w[0] : w[1];
}
