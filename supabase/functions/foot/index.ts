// OVOFA · pronostics football automatiques
// Récupère matchs + cotes (API-Football), calcule probabilités et scores (modèle de Poisson calé sur les cotes),
// choisit un conseil, puis valide seul gagné/perdu à la fin des matchs.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-region, x-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

// Championnats suivis
const LEAGUES = new Set([1, 2, 3, 4, 5, 6, 9, 10, 12, 13, 15, 20, 29, 30, 32, 34, 39, 40, 45, 48, 61, 62, 66, 71, 78, 79, 81, 88, 94, 103, 113, 119, 128, 135, 136, 137, 140, 141, 143, 144, 179, 197, 200, 202, 203, 207, 218, 233, 235, 253, 262, 288, 307, 848]);
const DONE = new Set(["FT", "AET", "PEN"]);
const VOID = new Set(["PST", "CANC", "ABD", "AWD", "WO"]);

let KEY = "";
let CALLS = 0;
async function api(path: string) {
  CALLS++;
  const r = await fetch("https://v3.football.api-sports.io/" + path, { headers: { "x-apisports-key": KEY } });
  if (!r.ok) throw new Error("API " + r.status);
  return await r.json();
}
const ymd = (d: Date) => d.toISOString().slice(0, 10);

// ---------- modèle ----------
const MAXG = 8;
const fact = [1]; for (let i = 1; i <= MAXG; i++) fact[i] = fact[i - 1] * i;
const pois = (l: number) => Array.from({ length: MAXG + 1 }, (_, k) => Math.exp(-l) * l ** k / fact[k]);
const LAM: number[] = []; for (let l = 0.15; l <= 3.6; l += 0.05) LAM.push(+l.toFixed(2));
const PM = LAM.map(pois);

function matrix(a: number[], b: number[]) {
  const m: number[][] = [];
  for (let i = 0; i <= MAXG; i++) { m[i] = []; for (let j = 0; j <= MAXG; j++) m[i][j] = a[i] * b[j]; }
  return m;
}
function stats(m: number[][]) {
  let h = 0, d = 0, a = 0, o15 = 0, o25 = 0, o35 = 0, btts = 0;
  for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) {
    const p = m[i][j];
    if (i > j) h += p; else if (i === j) d += p; else a += p;
    if (i + j > 1) o15 += p; if (i + j > 2) o25 += p; if (i + j > 3) o35 += p;
    if (i > 0 && j > 0) btts += p;
  }
  return { h, d, a, o15, o25, o35, btts };
}
const norm = (xs: number[]) => { const inv = xs.map((x) => 1 / x), s = inv.reduce((p, q) => p + q, 0); return inv.map((x) => x / s); };

function model(o: any) {
  const [ph, pd, pa] = norm([o.h, o.d, o.a]);
  const po25 = o.o25 && o.u25 ? norm([o.o25, o.u25])[0] : null;
  let best = { e: 1e9, i: 0, j: 0 };
  for (let i = 0; i < LAM.length; i++) for (let j = 0; j < LAM.length; j++) {
    const s = stats(matrix(PM[i], PM[j]));
    let e = (s.h - ph) ** 2 + (s.d - pd) ** 2 + (s.a - pa) ** 2;
    if (po25 != null) e += (s.o25 - po25) ** 2;
    if (e < best.e) best = { e, i, j };
  }
  const m = matrix(PM[best.i], PM[best.j]), s = stats(m);
  const sc: [string, number][] = [];
  for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5; j++) sc.push([`${i}-${j}`, m[i][j]]);
  sc.sort((x, y) => y[1] - x[1]);
  return { s, lh: LAM[best.i], la: LAM[best.j], scores: sc.slice(0, 3).map(([k, p]) => [k, Math.round(p * 1000) / 10]) };
}

function pickTip(home: string, away: string, o: any, s: any) {
  const C: [string, string, number, number | undefined][] = [
    ["H", "Victoire " + home, s.h, o.h], ["D", "Match nul", s.d, o.d], ["A", "Victoire " + away, s.a, o.a],
    ["1X", home + " ou nul", s.h + s.d, o.dc1x], ["X2", away + " ou nul", s.a + s.d, o.dcx2],
    ["O15", "Plus de 1,5 buts", s.o15, o.o15], ["O25", "Plus de 2,5 buts", s.o25, o.o25],
    ["U25", "Moins de 2,5 buts", 1 - s.o25, o.u25], ["U35", "Moins de 3,5 buts", 1 - s.o35, o.u35],
    ["BTTS", "Les deux équipes marquent", s.btts, o.btts],
  ];
  const ok = C.filter((c) => c[3] && c[3] >= 1.3 && c[3] <= 3.2);
  if (!ok.length) return null;
  // la plus probable, en favorisant légèrement les cotes intéressantes (valeur)
  ok.sort((x, y) => (y[2] * (1 + 0.15 * Math.min(1, y[2] * (y[3] as number) - 1))) - (x[2] * (1 + 0.15 * Math.min(1, x[2] * (x[3] as number) - 1))));
  const [code, label, p, odd] = ok[0];
  return { code, label, p: Math.round(p * 100), odd };
}
function won(code: string, gh: number, ga: number) {
  const t = gh + ga;
  return ({ H: gh > ga, D: gh === ga, A: ga > gh, "1X": gh >= ga, X2: ga >= gh, O15: t > 1, O25: t > 2, U25: t < 3, U35: t < 4, BTTS: gh > 0 && ga > 0 } as Record<string, boolean>)[code];
}

function readOdds(bk: any) {
  const o: any = {};
  for (const b of bk?.bets ?? []) {
    const v = (n: string) => { const x = b.values.find((y: any) => String(y.value) === n); return x ? +x.odd : undefined; };
    if (b.id === 1) { o.h = v("Home"); o.d = v("Draw"); o.a = v("Away"); }
    if (b.id === 5) { o.o15 = v("Over 1.5"); o.o25 = v("Over 2.5"); o.u25 = v("Under 2.5"); o.u35 = v("Under 3.5"); }
    if (b.id === 8) { o.btts = v("Yes"); }
    if (b.id === 12) { o.dc1x = v("Home/Draw"); o.dcx2 = v("Draw/Away"); }
  }
  return o;
}

// ---------- récupération ----------
async function fetchDay(day: string) {
  const fx = (await api(`fixtures?date=${day}&timezone=UTC`)).response ?? [];
  const mine = fx.filter((f: any) => LEAGUES.has(f.league.id));
  if (!mine.length) return 0;
  const rows = mine.map((f: any) => ({
    id: f.fixture.id, day, kickoff: f.fixture.date, league_id: f.league.id, league: f.league.name, country: f.league.country,
    flag: f.league.flag, league_logo: f.league.logo, home: f.teams.home.name, away: f.teams.away.name,
    home_logo: f.teams.home.logo, away_logo: f.teams.away.logo, status: f.fixture.status.short, gh: f.goals.home, ga: f.goals.away, updated_at: new Date().toISOString(),
  }));
  await db.from("foot_matches").upsert(rows);
  // cotes par championnat (Bet365 = 8, sinon 1er bookmaker)
  const groups = new Map<string, number[]>();
  for (const f of mine) if (f.fixture.status.short === "NS") { const k = f.league.id + ":" + f.league.season; groups.set(k, [...(groups.get(k) ?? []), f.fixture.id]); }
  const want = new Set(mine.map((f: any) => f.fixture.id));
  const odds = new Map<number, any>();
  for (const k of groups.keys()) {
    const [lg, se] = k.split(":");
    for (let page = 1; page <= 5; page++) {
      const r = await api(`odds?league=${lg}&season=${se}&date=${day}&page=${page}`);
      for (const it of r.response ?? []) {
        if (!want.has(it.fixture.id)) continue;
        const bk = it.bookmakers.find((b: any) => b.id === 8) ?? it.bookmakers[0];
        if (bk) odds.set(it.fixture.id, readOdds(bk));
      }
      if (!r.paging || r.paging.current >= r.paging.total) break;
    }
  }
  const byId = new Map(mine.map((f: any) => [f.fixture.id, f]));
  for (const [id, o] of odds) {
    if (!o.h || !o.d || !o.a) continue;
    const f: any = byId.get(id), md = model(o);
    const tip = pickTip(f.teams.home.name, f.teams.away.name, o, md.s);
    const pred = { ph: Math.round(md.s.h * 100), pd: Math.round(md.s.d * 100), pa: Math.round(md.s.a * 100) };
    await db.from("foot_matches").update({ odds: o, pred, tip: tip ? { ...tip, scores: md.scores, o25: Math.round(md.s.o25 * 100), btts: Math.round(md.s.btts * 100) } : { scores: md.scores, o25: Math.round(md.s.o25 * 100), btts: Math.round(md.s.btts * 100) } }).eq("id", id);
  }
  return mine.length;
}

async function results() {
  const since = ymd(new Date(Date.now() - 2 * 864e5));
  const { data } = await db.from("foot_matches").select("id,status,tip").gte("day", since).lt("kickoff", new Date(Date.now() - 5 * 60e3).toISOString()).not("status", "in", "(FT,AET,PEN,PST,CANC,ABD,AWD,WO)");
  const ids = (data ?? []).map((m: any) => m.id);
  const tips = new Map((data ?? []).map((m: any) => [m.id, m.tip]));
  let n = 0;
  for (let i = 0; i < ids.length; i += 20) {
    const r = await api(`fixtures?ids=${ids.slice(i, i + 20).join("-")}`);
    for (const f of r.response ?? []) {
      const st = f.fixture.status.short, gh = f.goals.home, ga = f.goals.away;
      const up: any = { status: st, gh, ga, updated_at: new Date().toISOString() };
      if (DONE.has(st) && gh != null && ga != null) {
        // score à la fin du temps réglementaire pour les paris
        const ft = f.score?.fulltime; const h = ft?.home ?? gh, a = ft?.away ?? ga;
        up.gh = h; up.ga = a;
        const t: any = tips.get(f.fixture.id);
        if (t?.code) up.result = won(t.code, h, a) ? "w" : "l";
        if (t?.scores?.length) up.score_hit = t.scores[0][0] === `${h}-${a}`;
        n++;
      }
      if (VOID.has(st)) up.result = null;
      await db.from("foot_matches").update(up).eq("id", f.fixture.id);
    }
  }
  return n;
}

async function tick(force = false) {
  const { data: k } = await db.from("coffre_cfg").select("v").eq("k", "apifootball").maybeSingle();
  KEY = (k?.v as any)?.key ?? "";
  if (!KEY) return { error: "no key" };
  const { data: L } = await db.from("coffre_cfg").select("v").eq("k", "foot_last").maybeSingle();
  const last = +((L?.v as any)?.t ?? 0);
  let fetched = 0;
  if (force || Date.now() - last > 6 * 3600e3) {
    for (const d of [new Date(), new Date(Date.now() + 864e5)]) fetched += await fetchDay(ymd(d));
    await db.from("coffre_cfg").upsert({ k: "foot_last", v: { t: Date.now() } });
  }
  const finished = await results();
  return { fetched, finished, calls: CALLS };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.a === "tick") {
      if (req.headers.get("x-cron") !== Deno.env.get("COFFRE_CRON")) return out({ error: "cron" }, 401);
      return out(await tick(false));
    }
    if (body.a === "admin_run") {
      const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
      const { data: { user } } = await db.auth.getUser(jwt);
      if (!user) return out({ error: "auth" }, 401);
      const { data: adm } = await db.from("admins").select("id").eq("id", user.id).maybeSingle();
      if (!adm) return out({ error: "admin" }, 403);
      return out(await tick(true));
    }
    return out({ error: "action" }, 400);
  } catch (e) {
    return out({ error: (e as Error).message }, 500);
  }
});
