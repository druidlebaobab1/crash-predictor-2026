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

type To = { email: string; prenom: string };
const fill = (htm: string, x: To) => htm.replace(/\{\{ params\.hello \}\}/g, esc(x.prenom ? `Bonjour ${x.prenom},` : "Bonjour,")).replace(/\{\{ params\.prenom \}\}/g, esc(x.prenom));

// Clé SMTP (xsmtpsib-) : relais SMTP Brevo, port 465. Une adresse refusée n'arrête pas l'envoi des autres.
async function smtp(c: Cfg, subject: string, htm: string, to: To[]) {
  const t = nodemailer.createTransport({ host: "smtp-relay.brevo.com", port: 465, secure: true, pool: true, maxConnections: 3, auth: { user: c.user || "b853be001@smtp-brevo.com", pass: c.key! } });
  let ok = 0, last = "";
  try {
    for (const x of to) {
      try { await t.sendMail({ from: { name: c.name || "OVOFA", address: c.from! }, to: x.email, subject, html: fill(htm, x) }); ok++; }
      catch (e) { last = (e as Error).message; if (/auth|535|credential/i.test(last)) throw new Error("Clé Brevo refusée : vérifie la clé SMTP dans les réglages."); }
    }
  } finally { t.close(); }
  if (!ok && to.length) throw new Error("Brevo n'a rien accepté : " + last.slice(0, 160));
  return ok;
}

async function brevo(c: Cfg, subject: string, htm: string, to: To[]) {
  if (c.key!.startsWith("xsmtpsib")) return smtp(c, subject, htm, to);
  const hello = (x: To) => x.prenom ? `Bonjour ${x.prenom},` : "Bonjour,";
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": c.key!, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { email: c.from, name: c.name || "OVOFA" }, subject, htmlContent: htm, messageVersions: to.map((x) => ({ to: [{ email: x.email }], params: { prenom: x.prenom || "", hello: hello(x) } })) }),
  });
  if (!r.ok) throw new Error("Brevo " + r.status + " : " + (await r.text()).slice(0, 200));
  return to.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) return out({ error: "auth" }, 401);
    const { data: adm } = await db.from("admins").select("id").eq("id", user.id).maybeSingle();
    if (!adm) return out({ error: "admin" }, 403);
    const c = await cfg();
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
      const { data } = await db.from("profiles").select("country,lang").not("email", "is", null).limit(20000);
      const fr = (data ?? []).filter((p) => p.lang ? p.lang === "fr" : FR.has(String(p.country || "").toUpperCase())).length;
      const { data: m } = await db.from("profiles").select("id").not("email", "is", null).gt("premium_until", new Date().toISOString()).limit(20000);
      const tot = (data ?? []).length, mem = (m ?? []).length;
      return out({ fr, other: tot - fr, total: tot, members: mem, free: tot - mem });
    }
    if (!c.key || !c.from) return out({ error: "Ajoute d'abord ta clé Brevo et l'adresse d'envoi (réglages en bas de cette page)." }, 400);
    const subject = String(b.subject ?? "").slice(0, 120), body = String(b.body ?? "").slice(0, 5000);
    const title = String(b.title ?? "").trim().slice(0, 90);
    const btn = String(b.btn || "Ouvrir OVOFA").slice(0, 40), link = /^https:\/\//.test(String(b.link)) ? String(b.link) : "https://ovofa.com/";
    if (!subject || !body) return out({ error: "Objet et message obligatoires." }, 400);
    const htm = html(subject, title, body, btn, link);
    if (b.a === "test") {
      // Test : une seule adresse, celle écrite par l'admin (sinon la sienne). Jamais la liste.
      const to = String(b.to || user.email || "").trim().toLowerCase().slice(0, 160);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return out({ error: "Adresse e-mail de test invalide." }, 400);
      const { data: pr } = await db.from("profiles").select("pseudo").eq("email", to).maybeSingle();
      await brevo(c, subject, htm, [{ email: to, prenom: String(pr?.pseudo || "").trim().slice(0, 40) }]);
      return out({ sent: 1, to });
    }
    if (b.a === "send") {
      const T = String(b.target ?? "all"), off = Math.max(0, +b.offset || 0), now = Date.now();
      const { data } = await db.from("profiles").select("email,pseudo,country,lang,premium_until").not("email", "is", null).order("created_at").limit(20000);
      const L = (data ?? []).filter((p) => {
        const fr = p.lang ? p.lang === "fr" : FR.has(String(p.country || "").toUpperCase()), act = p.premium_until && Date.parse(p.premium_until) > now;
        return T === "fr" ? fr : T === "other" ? !fr : T === "members" ? act : T === "free" ? !act : true;
      });
      const part = L.slice(off, off + 50).map((p) => ({ email: p.email!, prenom: String(p.pseudo || "").trim().slice(0, 40) }));
      const ok = part.length ? await brevo(c, subject, htm, part) : 0;
      const next = off + part.length;
      return out({ sent: ok, failed: part.length - ok, done: next, total: L.length, next: next < L.length ? next : null });
    }
    return out({ error: "action" }, 400);
  } catch (e) { return out({ error: (e as Error).message }, 500); }
});
