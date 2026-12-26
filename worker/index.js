// OVOFA — petit serveur devant le site : garde la connexion des membres dans un cookie
// posé par le serveur (HttpOnly, 400 jours). Safari n'efface pas ce type de cookie au bout de 7 jours.
const C = "ovk", AGE = 400 * 86400;
const json = (b, h = {}) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json", "cache-control": "no-store", ...h } });
const cookie = (v, age) => `${C}=${v}; Path=/k; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (u.hostname === "www.ovofa.com") { u.hostname = "ovofa.com"; return Response.redirect(u.toString(), 301); }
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
    if (u.pathname === "/d/foot") return foot(u, ctx);
    return env.ASSETS.fetch(req);
  },
};

// Matchs du jour servis par Cloudflare (copie gardée 60 s au plus près du visiteur) : chargement rapide même avec une petite connexion.
const SBU = "https://femfenzmuboggbxvdbvm.supabase.co", SBK = "sb_publishable_lJVw2blPJNhAk7vdlgtDiw_gcMgKA4s";
const COLS = "id,sport,day,kickoff,league_id,league,country,flag,league_logo,home,away,home_logo,away_logo,status,gh,ga,xt,odds,pred,result,score_hit";
async function foot(u, ctx) {
  const f = u.searchParams.get("f") || "", t = u.searchParams.get("t") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return json({ error: "dates" });
  const key = new Request(`https://ovofa.com/d/foot?f=${f}&t=${t}`), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit;
  const H = { apikey: SBK, Authorization: `Bearer ${SBK}`, "content-type": "application/json" };
  const [m, tp, w] = await Promise.all([
    fetch(`${SBU}/rest/v1/foot_matches?select=${COLS}&day=gte.${f}&day=lte.${t}&order=kickoff&limit=2000`, { headers: H }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`${SBU}/rest/v1/rpc/foot_tips`, { method: "POST", headers: H, body: JSON.stringify({ p_from: f, p_to: t }) }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch(`${SBU}/rest/v1/rpc/foot_wins`, { method: "POST", headers: H, body: JSON.stringify({ p_limit: 2000 }) }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
  ]);
  if (!m) return json({ error: "db" });
  const res = new Response(JSON.stringify({ m, t: tp, w }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=30, s-maxage=60" } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
