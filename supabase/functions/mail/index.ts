// E-MAIL À TOUS (admin) via l'API Brevo — la clé reste ici, côté serveur (coffre_cfg k='brevo').
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import nodemailer from "npm:nodemailer@6.9.16";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-region", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const FR = new Set("CI SN ML BF NE TG BJ GN CM GA CG CD TD CF FR BE CH LU MC MG KM DJ RW BI HT MA DZ TN MR SC VU NC PF RE GP MQ GF YT CA".split(" "));
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

type Cfg = { key?: string; from?: string; name?: string; user?: string };
const cfg = async (): Promise<Cfg> => (await db.from("coffre_cfg").select("v").eq("k", "brevo").maybeSingle()).data?.v ?? {};

// Gabarit : OVOFA, grand titre doré, « Bonjour <pseudo>, » ajouté tout seul, le message, le bouton doré.
function html(subject: string, title: string, body: string, btn: string, link: string) {
  const txt = esc(body.replace(/\{prenom\}/gi, "{{P}}")).replace(/\{\{P\}\}/g, "{{ params.prenom }}").trim().replace(/\n/g, "<br>");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#0b0b0c;font-family:Arial,Helvetica,sans-serif"><table width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b0c;padding:24px 12px"><tr><td align="center"><table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#141416;border:1px solid #3a3222;border-radius:18px;padding:28px 24px"><tr><td style="text-align:center;color:#c9a84c;font-size:13px;letter-spacing:4px;font-weight:bold">OVOFA</td></tr><tr><td style="padding:18px 0 14px;color:#f1dc9c;font-size:22px;line-height:1.3;font-weight:bold;text-align:center">${esc(title || subject)}</td></tr><tr><td style="color:#f1ece2;font-size:16px;font-weight:bold;padding-bottom:10px">{{ params.hello }}</td></tr><tr><td style="color:#d9d4ca;font-size:15px;line-height:1.6">${txt}</td></tr><tr><td align="center" style="padding:24px 0 6px"><a href="${esc(link)}" style="display:inline-block;background:#c9a84c;color:#16130a;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 30px;border-radius:12px">${esc(btn)}</a></td></tr><tr><td style="padding-top:18px;color:#6d675c;font-size:11px;text-align:center">ovofa.com</td></tr></table></td></tr></table></body></html>`;
}

function plain(body: string) {
  const txt = esc(body.replace(/\{prenom\}/gi, "{{P}}")).replace(/\{\{P\}\}/g, "{{ params.prenom }}").trim()
    .replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, "<br>");
  return `<!doctype html><html><head><meta charset="utf-8"></head><body><div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#202124">{{ params.hello }}<br><br>${txt}</div></body></html>`;
}

type To = { email: string; prenom: string; en?: boolean };
// « Bonjour <pseudo>, » ou, pour le mode anglais, « Hello <pseudo>, »
const hi = (x: To) => { const w = x.en ? "Hello" : "Bonjour"; return x.prenom ? `${w} ${x.prenom},` : `${w},`; };
const fill = (htm: string, x: To) => htm.replace(/\{\{ params\.hello \}\}/g, esc(hi(x))).replace(/\{\{ params\.prenom \}\}/g, esc(x.prenom));

// Clé SMTP (xsmtpsib-) : relais SMTP Brevo, port 465. Une adresse refusée n'arrête pas l'envoi des autres.
async function smtp(c: Cfg, subject: string, htm: string, to: To[]) {
  const t = nodemailer.createTransport({ host: "smtp-relay.brevo.com", port: 465, secure: true, pool: true, maxConnections: 3, auth: { user: c.user || "b853be001@smtp-brevo.com", pass: c.key! } });
  const ok: string[] = [], bad: string[] = []; let last = "";
  try {
    for (const x of to) {
      try { await t.sendMail({ from: { name: c.name || "OVOFA", address: c.from! }, to: x.email, subject, html: fill(htm, x) }); ok.push(x.email); }
      catch (e) { last = (e as Error).message; if (/auth|535|credential/i.test(last)) throw new Error("Clé Brevo refusée : vérifie la clé SMTP dans les réglages."); bad.push(x.email); }
    }
  } finally { t.close(); }
  if (!ok.length && to.length) throw new Error("Brevo n'a rien accepté : " + last.slice(0, 160));
  return { ok, bad };
}

async function brevo(c: Cfg, subject: string, htm: string, to: To[]): Promise<{ ok: string[]; bad: string[] }> {
  if (c.key!.startsWith("xsmtpsib")) return smtp(c, subject, htm, to);
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": c.key!, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { email: c.from, name: c.name || "OVOFA" }, subject, htmlContent: htm, messageVersions: to.map((x) => ({ to: [{ email: x.email }], params: { prenom: x.prenom || "", hello: hi(x) } })) }),
  });
  if (!r.ok) throw new Error("Brevo " + r.status + " : " + (await r.text()).slice(0, 200));
  return { ok: to.map((x) => x.email), bad: [] };
}

async function allProfiles(db: any, cols: string) {
  const out: any[] = [];
  for (let i = 0; i < 200; i++) {
    const { data, error } = await db.from("profiles").select(cols).not("email", "is", null).order("created_at").range(i * 1000, i * 1000 + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    // Relance auto : paiement commencé mais pas terminé → 1 seul mail, 45 min après (jamais aux abonnés, jamais 2 fois)
    if (b.a === "recover") {
      if (req.headers.get("x-cron") !== Deno.env.get("COFFRE_CRON")) return out({ error: "cron" }, 401);
      const c = await cfg(); if (!c.key || !c.from) return out({ sent: 0, why: "cfg" });
      if (b.to) { const t = b.to === "self" ? c.from! : String(b.to); const r = await brevo(c, "Votre accès OVOFA vous attend ⏳", html("Votre accès OVOFA vous attend ⏳", "Votre accès vous attend ⏳", "Vous avez commencé à débloquer votre accès OVOFA, mais le paiement ne s'est pas terminé.\n\nPas d'inquiétude : votre place est toujours là.\n\nMobile Money, carte ou crypto : ça prend moins d'une minute.", "Terminer mon accès", "https://ovofa.com/?pay=1"), [{ email: t, prenom: "" }]); return out({ test: r.ok.length }); }
      const { data: R } = await db.rpc("recover_list");
      const now = Date.now(), L = ((R ?? []) as any[]).filter((r) => r.email && !r.mail_at && now - Date.parse(r.t0) >= 45 * 60e3 && now - Date.parse(r.t0) < 24 * 3600e3).slice(0, 150);
      const FRL: To[] = [], ENL: To[] = [];
      for (const r of L) {
        const fr = r.lang ? r.lang === "fr" : FR.has(String(r.country || "").toUpperCase());
        (fr ? FRL : ENL).push({ email: r.email, prenom: String(r.pseudo || "").trim().slice(0, 40), en: !fr });
      }
      if (L.length) await db.from("recover_log").upsert(L.map((r) => ({ user_id: r.user_id, mail_at: new Date().toISOString() })));
      let sent = 0;
      if (FRL.length) try { sent += (await brevo(c, "Votre accès OVOFA vous attend ⏳", html("Votre accès OVOFA vous attend ⏳", "Votre accès vous attend ⏳", "Vous avez commencé à débloquer votre accès OVOFA, mais le paiement ne s'est pas terminé.\n\nPas d'inquiétude : votre place est toujours là.\n\nMobile Money, carte ou crypto : ça prend moins d'une minute.", "Terminer mon accès", "https://ovofa.com/?pay=1"), FRL)).ok.length; } catch (_) { /* refus : pas de nouvel essai */ }
      if (ENL.length) try { sent += (await brevo(c, "Your OVOFA access is waiting ⏳", html("Your OVOFA access is waiting ⏳", "Your access is waiting ⏳", "You started unlocking your OVOFA access, but the payment wasn't completed.\n\nNo worries: your spot is still here.\n\nMobile Money, card or crypto: it takes less than a minute.", "Complete my access", "https://ovofa.com/?pay=1"), ENL)).ok.length; } catch (_) { /* refus : pas de nouvel essai */ }
      return out({ sent, waiting: ((R ?? []) as any[]).length });
    }
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) return out({ error: "auth" }, 401);
    const { data: adm } = await db.from("admins").select("id").eq("id", user.id).maybeSingle();
    if (!adm) return out({ error: "admin" }, 403);
    const c = await cfg();
    // Réponse de l'admin dans la messagerie : le membre reçoit aussi un mail
    if (b.a === "reply") {
      const { data: pr } = await db.from("profiles").select("email,pseudo,lang,country").eq("id", String(b.uid ?? "")).maybeSingle();
      if (!pr?.email || !c.key || !c.from) return out({ sent: 0 });
      const fr = pr.lang ? pr.lang === "fr" : FR.has(String(pr.country || "").toUpperCase());
      const txt = String(b.body ?? "").slice(0, 1500);
      const htm = fr ? html("Nouveau message d'OVOFA", "Vous avez une réponse 💬", txt, "Ouvrir OVOFA", "https://ovofa.com/")
                     : html("New message from OVOFA", "You have a reply 💬", txt, "Open OVOFA", "https://ovofa.com/");
      try { await brevo(c, fr ? "Nouveau message d'OVOFA 💬" : "New message from OVOFA 💬", htm, [{ email: pr.email, prenom: String(pr.pseudo || "").trim().slice(0, 40), en: !fr }]); return out({ sent: 1 }); }
      catch (_) { return out({ sent: 0 }); }
    }
    if (b.a === "cfg_get") return out({ key: !!c.key, end: c.key ? "…" + c.key.slice(-4) : "", from: c.from ?? "", name: c.name ?? "OVOFA" });
    if (b.a === "cfg_set") {
      const n: Cfg = { ...c };
      if (b.key) n.key = String(b.key).trim();
      if (b.from) n.from = String(b.from).trim();
      if (b.name) n.name = String(b.name).trim().slice(0, 40);
      await db.from("coffre_cfg").upsert({ k: "brevo", v: n });
      return out({ ok: true });
    }
    if (b.a === "count") {
      const now = Date.now();
      const data = await allProfiles(db, "country,lang,premium_until");
      const all = data ?? [], act = (p: { premium_until: string | null }) => !!p.premium_until && Date.parse(p.premium_until) > now;
      const free = all.filter((p) => !act(p)), isFr = (p: { lang: string | null; country: string | null }) => p.lang ? p.lang === "fr" : FR.has(String(p.country || "").toUpperCase());
      const fr = free.filter(isFr).length;
      return out({ fr, other: free.length - fr, total: free.length, members: all.length - free.length, all: all.length });
    }
    if (b.a === "stop") {
      await db.from("mail_campaigns").update({ stopped: true }).eq("done", false);
      return out({ ok: true });
    }
    if (b.a === "pending") {
      const { data: cp } = await db.from("mail_campaigns").select("target,subject,title,body,btn,link,sent,total").eq("done", false).gt("updated_at", new Date(Date.now() - 6 * 3600e3).toISOString()).order("id", { ascending: false }).limit(1).maybeSingle();
      return out({ pending: cp ?? null });
    }
    if (!c.key || !c.from) return out({ error: "Ajoute d'abord ta clé Brevo et l'adresse d'envoi (réglages en bas de cette page)." }, 400);
    const subject = String(b.subject ?? "").slice(0, 120), body = String(b.body ?? "").slice(0, 5000);
    const title = String(b.title ?? "").trim().slice(0, 90);
    const btn = String(b.btn || (b.target === "other" ? "Open OVOFA" : "Ouvrir OVOFA")).slice(0, 40), link = /^https:\/\//.test(String(b.link)) ? String(b.link) : "https://ovofa.com/";
    if (!subject || !body) return out({ error: "Objet et message obligatoires." }, 400);
    const simple = b.style === "simple";
    const htm = simple ? plain(body) : html(subject, title, body, btn, link);
    if (b.a === "test") {
      // Test : une seule adresse, celle écrite par l'admin (sinon la sienne). Jamais la liste.
      const to = String(b.to || user.email || "").trim().toLowerCase().slice(0, 160);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return out({ error: "Adresse e-mail de test invalide." }, 400);
      const { data: pr } = await db.from("profiles").select("pseudo").eq("email", to).maybeSingle();
      await brevo(c, subject, htm, [{ email: to, prenom: String(pr?.pseudo || "").trim().slice(0, 40), en: b.target === "other" }]);
      return out({ sent: 1, to });
    }
    if (b.a === "send") {
      // Chaque envoi est enregistré (mail_campaigns) avec les adresses déjà servies (mail_log) :
      // le même e-mail renvoyé dans les 6 h reprend là où il s'est arrêté, personne ne le reçoit deux fois.
      const T = String(b.target ?? "all"), now = Date.now();
      const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode([T, subject, title, body, btn, link, simple ? "s" : ""].join("\u0001"))))).map((x) => x.toString(16).padStart(2, "0")).join("");
      const data = await allProfiles(db, "email,pseudo,country,lang,premium_until");
      const L = (data ?? []).filter((p) => {
        const fr = p.lang ? p.lang === "fr" : FR.has(String(p.country || "").toUpperCase()), act = p.premium_until && Date.parse(p.premium_until) > now;
        // Relance : jamais aux abonnés qui ont un abonnement en cours.
        if (act) return false;
        return T === "fr" ? fr : T === "other" ? !fr : true;
      });
      let { data: cp } = await db.from("mail_campaigns").select("id").eq("h", h).gt("created_at", new Date(now - 6 * 3600e3).toISOString()).order("id", { ascending: false }).limit(1).maybeSingle();
      if (!cp) {
        // un seul envoi à la fois par public : refuse un 2e envoi pendant qu'un autre tourne (évite les doublons)
        const { data: run } = await db.from("mail_campaigns").select("id").eq("target", T).eq("done", false).eq("stopped", false).gt("updated_at", new Date(now - 3 * 60e3).toISOString()).limit(1).maybeSingle();
        if (run) return out({ error: "Un envoi est déjà en cours pour ce public. Attends qu'il se termine." }, 409);
        cp = (await db.from("mail_campaigns").insert({ h, target: T, subject, title, body, btn, link, total: L.length }).select("id").single()).data;
        const skip = Math.max(0, Math.min(L.length, +b.skip || 0)); // reprise d'un ancien envoi interrompu (n° donné à la main)
        if (skip) await db.from("mail_log").upsert(L.slice(0, skip).map((p) => ({ campaign_id: cp!.id, email: String(p.email).toLowerCase() })), { ignoreDuplicates: true });
      }
      const id = cp!.id;
      // Bouton STOP : au premier appel d'un envoi on repart, ensuite un STOP arrête tout de suite.
      if (b.first) await db.from("mail_campaigns").update({ stopped: false }).eq("id", id);
      else { const { data: st } = await db.from("mail_campaigns").select("stopped").eq("id", id).single(); if (st?.stopped) return out({ stopped: true, sent: 0, failed: 0, done: 0, total: L.length, next: null }); }
      const seen = new Set<string>();
      // ne jamais renvoyer à quelqu'un qui a déjà reçu un e-mail à tous (même public) dans les 5 h, même si le texte a changé
      const { data: rc } = await db.from("mail_campaigns").select("id").eq("target", T).gt("created_at", new Date(Date.now() - 5 * 3600e3).toISOString());
      const ids = [...new Set([id, ...((rc ?? []) as any[]).map((x) => x.id)])];
      for (let i = 0; i < 100; i++) { const { data: lg } = await db.from("mail_log").select("email").in("campaign_id", ids).order("email").range(i * 1000, i * 1000 + 999); (lg ?? []).forEach((x) => seen.add(x.email)); if (!lg || lg.length < 1000) break; }
      const todo = L.filter((p) => !seen.has(String(p.email).toLowerCase()));
      const part = todo.slice(0, 500).map((p) => ({ email: p.email!, prenom: String(p.pseudo || "").trim().slice(0, 40), en: T === "other" }));
      const r = part.length ? await brevo(c, subject, htm, part) : { ok: [], bad: [] };
      const rows = [...r.ok.map((e) => ({ campaign_id: id, email: e.toLowerCase(), ok: true })), ...r.bad.map((e) => ({ campaign_id: id, email: e.toLowerCase(), ok: false }))];
      if (rows.length) await db.from("mail_log").upsert(rows, { ignoreDuplicates: true });
      const left = Math.max(0, todo.length - part.length), done = L.length - left;
      await db.from("mail_campaigns").update({ total: L.length, sent: done, done: left === 0, updated_at: new Date().toISOString() }).eq("id", id);
      return out({ sent: r.ok.length, failed: r.bad.length, done, total: L.length, next: left ? 1 : null });
    }
    return out({ error: "action" }, 400);
  } catch (e) { return out({ error: (e as Error).message }, 500); }
});
