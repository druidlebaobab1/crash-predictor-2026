// OVOFA · résultats en direct (API-Football), avec cache pour économiser les appels
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
let KEY = "";
const api = async (p: string) => { const r = await fetch("https://v3.football.api-sports.io/" + p, { headers: { "x-apisports-key": KEY } }); if (!r.ok) throw new Error("API " + r.status); return (await r.json()).response ?? []; };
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
      const off = Math.max(-7, Math.min(7, +b.off || 0));
      const d = new Date(Date.now() + off * 864e5).toISOString().slice(0, 10);
      const v = await cached("day:" + d, off === 0 ? 30 : off === -1 ? 600 : off < 0 ? 86400 : 1800, async () => (await api(`fixtures?date=${d}&timezone=UTC`)).map(slim));
      return out({ d, m: v });
    }
    if (b.a === "match") {
      const id = +b.id; if (!id) return out({ error: "id" }, 400);
      const { data: prev } = await db.from("live_cache").select("v").eq("k", "m:" + id).maybeSingle();
      const done = prev && ["FT", "AET", "PEN"].includes((prev.v as any)?.st);
      const v = await cached("m:" + id, done ? 864e3 : 60, async () => {
        const x = (await api(`fixtures?id=${id}`))[0]; if (!x) return null;
        return { ...slim(x), v: x.fixture.venue?.name, vc: x.fixture.venue?.city, ref: x.fixture.referee,
          lu: (x.lineups ?? []).map((l: any) => ({ f: l.formation, c: l.coach?.name, xi: (l.startXI ?? []).map((p: any) => [p.player.number, p.player.name, p.player.pos]), sb: (l.substitutes ?? []).map((p: any) => [p.player.number, p.player.name, p.player.pos]) })),
          ev: (x.events ?? []).map((e: any) => ({ m: e.time.elapsed, x: e.time.extra, tm: e.team.id === x.teams.home.id ? "h" : "a", ty: e.type, d: e.detail, p: e.player?.name, as: e.assist?.name })),
          sx: (x.statistics ?? []).map((s: any) => s.statistics) };
      });
      return out(v);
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
