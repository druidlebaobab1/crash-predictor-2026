// OVOFA — petit serveur devant le site : garde la connexion des membres dans un cookie
// posé par le serveur (HttpOnly, 400 jours). Safari n'efface pas ce type de cookie au bout de 7 jours.
const C = "ovk", AGE = 400 * 86400;
const json = (b, h = {}) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json", "cache-control": "no-store", ...h } });
const cookie = (v, age) => `${C}=${v}; Path=/k; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname.startsWith("/k/")) {
      if (req.method === "POST" && u.pathname === "/k/save") {
        const b = await req.json().catch(() => ({}));
        const rt = String(b.rt || "");
        if (!/^[A-Za-z0-9_\-.]{8,200}$/.test(rt)) return json({ ok: false });
        return json({ ok: true }, { "set-cookie": cookie(rt, AGE) });
      }
      if (u.pathname === "/k/get") {
        const m = (req.headers.get("cookie") || "").match(/(?:^|;\s*)ovk=([^;]+)/);
        return json({ rt: m ? m[1] : null });
      }
      if (req.method === "POST" && u.pathname === "/k/clear") return json({ ok: true }, { "set-cookie": cookie("", 0) });
      return json({ error: "not found" });
    }
    return env.ASSETS.fetch(req);
  },
};
