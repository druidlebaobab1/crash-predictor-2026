// OVOFA · résultats en direct (API-Football), avec cache pour économiser les appels
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
let KEY = "";
const api = async (p: string) => { const r = await fetch("https://v3.football.api-sports.io/" + p, { headers: { "x-apisports-key": KEY } }); if (!r.ok) throw new Error("API " + r.status); return (await r.json()).response ?? []; };
const DONE = new Set(["FT", "AET", "PEN", "AWD", "WO", "CANC", "ABD", "PST"]);
const MSG: Record<string, Record<string, string>> = {
  goal: { fr: "⚽ BUT ! {w}", en: "⚽ GOAL! {w}", es: "⚽ ¡GOL! {w}", pt: "⚽ GOLO! {w}", de: "⚽ TOR! {w}", it: "⚽ GOL! {w}", ru: "⚽ ГОЛ! {w}", tr: "⚽ GOL! {w}", zh: "⚽ 进球！{w}", hi: "⚽ गोल! {w}" },
  start: { fr: "▶️ Coup d'envoi", en: "▶️ Kick-off", es: "▶️ Comienza el partido", pt: "▶️ Início do jogo", de: "▶️ Anpfiff", it: "▶️ Calcio d'inizio", ru: "▶️ Матч начался", tr: "▶️ Maç başladı", zh: "▶️ 比赛开始", hi: "▶️ मैच शुरू" },
  ht: { fr: "⏸️ Mi-temps", en: "⏸️ Half-time", es: "⏸️ Descanso", pt: "⏸️ Intervalo", de: "⏸️ Halbzeit", it: "⏸️ Intervallo", ru: "⏸️ Перерыв", tr: "⏸️ Devre arası", zh: "⏸️ 中场", hi: "⏸️ हाफ़-टाइम" },
  end: { fr: "🏁 Fin du match", en: "🏁 Full time", es: "🏁 Final del partido", pt: "🏁 Fim do jogo", de: "🏁 Abpfiff", it: "🏁 Fine partita", ru: "🏁 Матч окончен", tr: "🏁 Maç bitti", zh: "🏁 比赛结束", hi: "🏁 मैच समाप्त" } };
async function vapid() { const { data } = await db.from("coffre_cfg").select("v").eq("k", "vapid").maybeSingle(); const v: any = data?.v; if (!v?.pub) return false; webpush.setVapidDetails("https://ovofa.com", v.pub, v.priv); return true; }
async function alertTick() {
  const { data: A } = await db.from("live_alerts").select("*").limit(5000);
  if (!A?.length) return { n: 0 };
  if (!KEY) { const { data: c } = await db.from("coffre_cfg").select("v").eq("k", "apifootball").maybeSingle(); KEY = (c?.v as any)?.key ?? ""; }
  const ids = [...new Set(A.map((a: any) => a.fid))]; const F: Record<number, any> = {};
  for (let i = 0; i < ids.length; i += 20) (await api(`fixtures?ids=${ids.slice(i, i + 20).join("-")}`)).forEach((x: any) => F[x.fixture.id] = x);
  if (!(await vapid())) return { error: "vapid" };
  let sent = 0;
  for (const a of A as any[]) {
    const x = F[a.fid]; if (!x) continue;
    const st = x.fixture.status.short, gh = x.goals.home ?? 0, ga = x.goals.away ?? 0, H = x.teams.home.name, W = x.teams.away.name, L = MSG.goal[a.lang] ? a.lang : "en";
    let t = "";
    if (a.st && gh + ga > (a.gh ?? 0) + (a.ga ?? 0)) t = MSG.goal[L].replace("{w}", gh > (a.gh ?? 0) ? H : W);
    else if (a.st && DONE.has(st) && !DONE.has(a.st)) t = MSG.end[L];
    else if (a.st === "HT" ? false : st === "HT" && a.st !== "HT") t = MSG.ht[L];
    else if (a.st === "NS" && LIVE.has(st)) t = MSG.start[L];
    if (t) {
      try { await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify({ title: t, body: `${H} ${gh} - ${ga} ${W}`, url: "/?live=" + a.fid, tag: "live" + a.fid }), { TTL: 600, urgency: "high" }); sent++; }
      catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) { await db.from("live_alerts").delete().eq("endpoint", a.endpoint); continue; } }
    }
    if (DONE.has(st)) await db.from("live_alerts").delete().eq("endpoint", a.endpoint).eq("fid", a.fid);
    else if (st !== a.st || gh !== a.gh || ga !== a.ga) await db.from("live_alerts").update({ st, gh, ga }).eq("endpoint", a.endpoint).eq("fid", a.fid);
  }
  return { n: A.length, sent };
}
const LIVE = new Set(["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"]);
async function cached(k: string, ttl: number, f: () => Promise<unknown>) {
  const { data } = await db.from("live_cache").select("v,at").eq("k", k).maybeSingle();
  if (data && Date.now() - Date.parse(data.at) < ttl * 1000) return data.v;
  if (!KEY) { const { data: c } = await db.from("coffre_cfg").select("v").eq("k", "apifootball").maybeSingle(); KEY = (c?.v as any)?.key ?? ""; }
  try { const v = await f(); await db.from("live_cache").upsert({ k, v, at: new Date().toISOString() }); return v; }
  catch (e) { if (data) return data.v; throw e; }
}
const slim = (x: any) => ({ id: x.fixture.id, t: x.fixture.date, st: x.fixture.status.short, mn: x.fixture.status.elapsed, ex: x.fixture.status.extra,
  lg: { id: x.league.id, n: x.league.name, c: x.league.country, f: x.league.flag, l: x.league.logo, r: x.league.round },
  h: { id: x.teams.home.id, n: x.teams.home.name, l: x.teams.home.logo }, a: { id: x.teams.away.id, n: x.teams.away.name, l: x.teams.away.logo }, gh: x.goals.home, ga: x.goals.away,
  ht: x.score?.halftime, pen: x.score?.penalty, ss: x.league.season });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    if (b.a === "day") {
      const off = Math.max(-60, Math.min(30, +b.off || 0));
      const d = new Date(Date.now() + off * 864e5).toISOString().slice(0, 10);
      const v = await cached("day:" + d, off === 0 ? 30 : off === -1 ? 600 : off < 0 ? 86400 : 1800, async () => (await api(`fixtures?date=${d}&timezone=UTC`)).map(slim));
      return out({ d, m: v });
    }
    if (b.a === "match") {
      const id = +b.id; if (!id) return out({ error: "id" }, 400);
      const { data: prev } = await db.from("live_cache").select("v").eq("k", "m2:" + id).maybeSingle();
      const done = prev && ["FT", "AET", "PEN"].includes((prev.v as any)?.st);
      const v = await cached("m2:" + id, done ? 864e3 : 60, async () => {
        const x = (await api(`fixtures?id=${id}`))[0]; if (!x) return null;
        return { ...slim(x), v: x.fixture.venue?.name, vc: x.fixture.venue?.city, ref: x.fixture.referee,
          lu: (x.lineups ?? []).map((l: any) => ({ f: l.formation, col: l.team?.colors?.player?.primary, c: l.coach?.name, xi: (l.startXI ?? []).map((p: any) => [p.player.number, p.player.name, p.player.pos, p.player.grid]), sb: (l.substitutes ?? []).map((p: any) => [p.player.number, p.player.name, p.player.pos]) })),
          ev: (x.events ?? []).map((e: any) => ({ m: e.time.elapsed, x: e.time.extra, tm: e.team.id === x.teams.home.id ? "h" : "a", ty: e.type, d: e.detail, p: e.player?.name, as: e.assist?.name })),
          sx: (x.statistics ?? []).map((s: any) => s.statistics) };
      });
      return out(v);
    }
    if (b.a === "tick") {
      if (req.headers.get("x-cron") !== Deno.env.get("COFFRE_CRON")) return out({ error: "cron" }, 401);
      return out(await alertTick());
    }
    if (b.a === "watch") {
      const s = b.sub, fid = +b.id; if (!s?.endpoint || !fid) return out({ error: "sub" }, 400);
      if (b.off) { await db.from("live_alerts").delete().eq("endpoint", s.endpoint).eq("fid", fid); return out({ ok: 1 }); }
      await db.from("live_alerts").upsert({ endpoint: s.endpoint, p256dh: s.keys?.p256dh, auth: s.keys?.auth, fid, lang: String(b.lang || "fr").slice(0, 2), st: b.st || "NS", gh: b.gh ?? 0, ga: b.ga ?? 0 });
      return out({ ok: 1 });
    }
    if (b.a === "inj") {
      const fid = +b.id; if (!fid) return out({ error: "id" }, 400);
      return out(await cached("inj:" + fid, 21600, async () => (await api(`injuries?fixture=${fid}`)).map((x: any) => ({ t: x.team.id, p: x.player.name, ty: x.player.type, r: x.player.reason }))));
    }
    if (b.a === "pl") {
      const fid = +b.id; if (!fid) return out({ error: "id" }, 400);
      return out(await cached("pl:" + fid, b.done ? 864e3 : 120, async () => (await api(`fixtures/players?fixture=${fid}`)).map((t: any) => ({ t: t.team.id, p: t.players.map((p: any) => { const s = p.statistics?.[0] ?? {}; return { n: p.player.name, r: s.games?.rating, g: s.goals?.total, as: s.goals?.assists, mn: s.games?.minutes }; }) }))));
    }
    if (b.a === "top") {
      const lg = +b.lg, ss = +b.ss; if (!lg || !ss) return out({ error: "lg" }, 400);
      return out(await cached(`ts:${lg}:${ss}`, 21600, async () => (await api(`players/topscorers?league=${lg}&season=${ss}`)).slice(0, 10).map((x: any) => ({ n: x.player.name, ph: x.player.photo, t: x.statistics?.[0]?.team?.name, tl: x.statistics?.[0]?.team?.logo, g: x.statistics?.[0]?.goals?.total, as: x.statistics?.[0]?.goals?.assists }))));
    }
    if (b.a === "h2h") {
      const a = +b.h, c = +b.w; if (!a || !c) return out({ error: "ids" }, 400);
      const k = [a, c].sort().join("-");
      return out(await cached("h2h:" + k, 86400, async () => (await api(`fixtures/headtohead?h2h=${a}-${c}&last=6`)).map(slim)));
    }
    if (b.a === "table") {
      const lg = +b.lg, ss = +b.ss; if (!lg || !ss) return out({ error: "lg" }, 400);
      return out(await cached(`tb:${lg}:${ss}`, 3600, async () => {
        const r = (await api(`standings?league=${lg}&season=${ss}`))[0];
        return (r?.league?.standings ?? []).map((g: any[]) => g.map((t: any) => ({ r: t.rank, id: t.team.id, n: t.team.name, l: t.team.logo, p: t.all.played, w: t.all.win, d: t.all.draw, lo: t.all.lose, gd: t.goalsDiff, pt: t.points, g: t.group, fo: t.form })));
      }));
    }
    if (b.a === "form") {
      const t = +b.t; if (!t) return out({ error: "t" }, 400);
      return out(await cached("fo:" + t, 21600, async () => (await api(`fixtures?team=${t}&last=5`)).map(slim)));
    }
    return out({ error: "action" }, 400);
  } catch (e) { return out({ error: (e as Error).message }, 500); }
});
