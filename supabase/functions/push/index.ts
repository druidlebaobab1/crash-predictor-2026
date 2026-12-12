// OVOFA · notifications push (Web Push, VAPID). Envoie seul : scores validés, grosses cotes gagnées,
// pronostics du jour, rappels pour ceux qui n'ont pas encore d'abonnement. Messages dans la langue de l'abonné.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

type Sub = { endpoint: string; p256dh: string; auth: string; user_id: string | null; lang: string | null; member?: boolean };
type Msg = Record<string, [string, string]>; // lang -> [titre, texte]
const LANGS = ["fr", "en", "es", "pt", "de", "it", "ru", "tr", "zh", "hi"];
const lg = (l: string | null) => { const c = (l || "fr").slice(0, 2).toLowerCase(); return LANGS.includes(c) ? c : "en"; };

// ---------- modèles de messages (10 langues) ----------
const M = {
  score: (m: string, s: string): Msg => ({
    fr: ["Score exact validé ✓", `${m} : ${s}. Notre score exact est tombé pile.`],
    en: ["Exact score confirmed ✓", `${m}: ${s}. Our exact score was spot on.`],
    es: ["Marcador exacto acertado ✓", `${m}: ${s}. Nuestro marcador exacto fue perfecto.`],
    pt: ["Placar exato confirmado ✓", `${m}: ${s}. Nosso placar exato acertou em cheio.`],
    de: ["Exaktes Ergebnis getroffen ✓", `${m}: ${s}. Unser exaktes Ergebnis war genau richtig.`],
    it: ["Risultato esatto centrato ✓", `${m}: ${s}. Il nostro risultato esatto era perfetto.`],
    ru: ["Точный счёт угадан ✓", `${m}: ${s}. Наш точный счёт совпал.`],
    tr: ["Kesin skor tuttu ✓", `${m}: ${s}. Kesin skor tahminimiz tam isabet.`],
    zh: ["准确比分命中 ✓", `${m}：${s}。我们的准确比分完全命中。`],
    hi: ["सटीक स्कोर सही ✓", `${m}: ${s}. हमारा सटीक स्कोर बिल्कुल सही रहा।`],
  }),
  win: (lab: string, odd: string, m: string, n: number): Msg => ({
    fr: [`Cote ${odd} validée ✓`, `${lab} (${m}).${n > 1 ? ` ${n} pronostics gagnés aujourd'hui.` : ""}`],
    en: [`Odds ${odd} won ✓`, `${lab} (${m}).${n > 1 ? ` ${n} winning tips today.` : ""}`],
    es: [`Cuota ${odd} ganada ✓`, `${lab} (${m}).${n > 1 ? ` ${n} pronósticos ganados hoy.` : ""}`],
    pt: [`Odd ${odd} confirmada ✓`, `${lab} (${m}).${n > 1 ? ` ${n} palpites certos hoje.` : ""}`],
    de: [`Quote ${odd} gewonnen ✓`, `${lab} (${m}).${n > 1 ? ` ${n} gewonnene Tipps heute.` : ""}`],
    it: [`Quota ${odd} vinta ✓`, `${lab} (${m}).${n > 1 ? ` ${n} pronostici vinti oggi.` : ""}`],
    ru: [`Коэф. ${odd} сыграл ✓`, `${lab} (${m}).${n > 1 ? ` ${n} выигрышных прогнозов сегодня.` : ""}`],
    tr: [`${odd} oran tuttu ✓`, `${lab} (${m}).${n > 1 ? ` Bugün ${n} kazanan tahmin.` : ""}`],
    zh: [`赔率 ${odd} 命中 ✓`, `${lab}（${m}）。${n > 1 ? `今日已命中 ${n} 场。` : ""}`],
    hi: [`ऑड्स ${odd} जीते ✓`, `${lab} (${m}).${n > 1 ? ` आज ${n} टिप्स जीते।` : ""}`],
  }),
  daily: (n: number, we: boolean): Msg => ({
    fr: [we ? "Gros week-end de foot ⚽" : "Pronostics du jour prêts ⚽", `${n} matchs analysés aujourd'hui : notre conseil et le score exact t'attendent.`],
    en: [we ? "Big football weekend ⚽" : "Today's predictions are ready ⚽", `${n} matches analysed today: our tip and the exact score are waiting for you.`],
    es: [we ? "Gran fin de semana de fútbol ⚽" : "Pronósticos del día listos ⚽", `${n} partidos analizados hoy: nuestro consejo y el marcador exacto te esperan.`],
    pt: [we ? "Grande fim de semana de futebol ⚽" : "Palpites do dia prontos ⚽", `${n} jogos analisados hoje: nossa dica e o placar exato esperam por você.`],
    de: [we ? "Großes Fußball-Wochenende ⚽" : "Die Tipps des Tages sind da ⚽", `${n} Spiele heute analysiert: unser Tipp und das exakte Ergebnis warten auf dich.`],
    it: [we ? "Grande weekend di calcio ⚽" : "Pronostici del giorno pronti ⚽", `${n} partite analizzate oggi: il nostro consiglio e il risultato esatto ti aspettano.`],
    ru: [we ? "Большие футбольные выходные ⚽" : "Прогнозы дня готовы ⚽", `Сегодня разобрано ${n} матчей: наш совет и точный счёт уже ждут тебя.`],
    tr: [we ? "Dolu dolu futbol hafta sonu ⚽" : "Günün tahminleri hazır ⚽", `Bugün ${n} maç analiz edildi: tavsiyemiz ve kesin skor seni bekliyor.`],
    zh: [we ? "足球大周末 ⚽" : "今日预测已就绪 ⚽", `今日已分析 ${n} 场比赛：我们的建议和准确比分等你查看。`],
    hi: [we ? "फ़ुटबॉल का बड़ा वीकेंड ⚽" : "आज के प्रेडिक्शन तैयार ⚽", `आज ${n} मैच विश्लेषित: हमारी टिप और सटीक स्कोर तैयार हैं।`],
  }),
  promo: (w: number): Msg => ({
    fr: ["Tes signaux t'attendent 🔓", `${w ? w + " pronostics gagnés cette semaine. " : ""}Débloque casino, foot, loterie et trading dès 10 $.`],
    en: ["Your signals are waiting 🔓", `${w ? w + " winning tips this week. " : ""}Unlock casino, football, lottery and trading from $10.`],
    es: ["Tus señales te esperan 🔓", `${w ? w + " pronósticos ganados esta semana. " : ""}Desbloquea casino, fútbol, lotería y trading desde 10 $.`],
    pt: ["Seus sinais esperam por você 🔓", `${w ? w + " palpites certos esta semana. " : ""}Desbloqueie cassino, futebol, loteria e trading a partir de 10 $.`],
    de: ["Deine Signale warten 🔓", `${w ? w + " gewonnene Tipps diese Woche. " : ""}Casino, Fußball, Lotto und Trading ab 10 $ freischalten.`],
    it: ["I tuoi segnali ti aspettano 🔓", `${w ? w + " pronostici vinti questa settimana. " : ""}Sblocca casino, calcio, lotteria e trading da 10 $.`],
    ru: ["Твои сигналы ждут 🔓", `${w ? w + " выигрышных прогнозов за неделю. " : ""}Открой казино, футбол, лотерею и трейдинг от 10 $.`],
    tr: ["Sinyallerin seni bekliyor 🔓", `${w ? "Bu hafta " + w + " kazanan tahmin. " : ""}Casino, futbol, piyango ve trading 10 $'dan başlayan fiyatlarla.`],
    zh: ["你的信号在等你 🔓", `${w ? "本周已命中 " + w + " 场。" : ""}10 美元起解锁赌场、足球、彩票和交易信号。`],
    hi: ["आपके सिग्नल इंतज़ार में 🔓", `${w ? "इस हफ़्ते " + w + " टिप्स जीते। " : ""}कैसीनो, फ़ुटबॉल, लॉटरी और ट्रेडिंग 10 $ से अनलॉक करें।`],
  }),
  lotto: (): Msg => ({
    fr: ["Les numéros du jour sont prêts 🎟️", "Nos combinaisons analysées pour les tirages d'aujourd'hui."],
    en: ["Today's numbers are ready 🎟️", "Our analysed combinations for today's draws."],
    es: ["Los números del día están listos 🎟️", "Nuestras combinaciones analizadas para los sorteos de hoy."],
    pt: ["Os números do dia estão prontos 🎟️", "Nossas combinações analisadas para os sorteios de hoje."],
    de: ["Die Zahlen des Tages sind da 🎟️", "Unsere analysierten Kombinationen für die heutigen Ziehungen."],
    it: ["I numeri del giorno sono pronti 🎟️", "Le nostre combinazioni analizzate per le estrazioni di oggi."],
    ru: ["Числа дня готовы 🎟️", "Наши проверенные комбинации для сегодняшних тиражей."],
    tr: ["Günün numaraları hazır 🎟️", "Bugünkü çekilişler için analiz ettiğimiz kombinasyonlar."],
    zh: ["今日号码已就绪 🎟️", "我们为今日开奖分析的号码组合。"],
    hi: ["आज के नंबर तैयार 🎟️", "आज के ड्रॉ के लिए हमारे विश्लेषित कॉम्बिनेशन।"],
  }),
};

// ---------- envoi ----------
let READY = false;
async function vapid() {
  if (READY) return true;
  const { data } = await db.from("coffre_cfg").select("v").eq("k", "vapid").maybeSingle();
  const v: any = data?.v; if (!v?.pub || !v?.priv) return false;
  webpush.setVapidDetails("https://ovofa.com", v.pub, v.priv); READY = true; return true;
}
async function subs(): Promise<Sub[]> {
  const { data } = await db.from("push_subs").select("endpoint,p256dh,auth,user_id,lang").lt("fails", 5).limit(20000);
  const S = (data ?? []) as Sub[];
  const ids = [...new Set(S.map((s) => s.user_id).filter(Boolean))] as string[];
  const mem = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const { data: p } = await db.from("profiles").select("id").in("id", ids.slice(i, i + 500)).gt("premium_until", new Date().toISOString());
    (p ?? []).forEach((x: any) => mem.add(x.id));
  }
  S.forEach((s) => s.member = !!(s.user_id && mem.has(s.user_id)));
  return S;
}
async function send(kind: string, msg: Msg, url: string, filter: (s: Sub) => boolean, S?: Sub[]) {
  if (!(await vapid())) return 0;
  const L = (S ?? await subs()).filter(filter);
  let ok = 0;
  for (let i = 0; i < L.length; i += 50) {
    await Promise.all(L.slice(i, i + 50).map(async (s) => {
      const [title, body] = msg[lg(s.lang)] ?? msg.en;
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title, body, url, tag: kind }), { TTL: 6 * 3600, urgency: "normal" });
        ok++; await db.from("push_subs").update({ last_ok: new Date().toISOString(), fails: 0 }).eq("endpoint", s.endpoint);
      } catch (e: any) {
        const code = e?.statusCode;
        if (code === 404 || code === 410) await db.from("push_subs").delete().eq("endpoint", s.endpoint);
        else await db.from("push_subs").update({ fails: 1 }).eq("endpoint", s.endpoint);
      }
    }));
  }
  await db.from("push_log").insert({ kind, title: msg.fr[0], body: msg.fr[1], sent: ok });
  return ok;
}

// ---------- programme automatique ----------
const ymd = (d: Date) => d.toISOString().slice(0, 10);
async function tick() {
  const r: any = {};
  const { data: C } = await db.from("coffre_cfg").select("v").eq("k", "push_last").maybeSingle();
  const st: any = C?.v ?? {}, now = new Date(), h = now.getUTCHours(), today = ymd(now), dow = now.getUTCDay(), we = dow === 0 || dow === 6;
  let S: Sub[] | null = null; const getS = async () => S ??= await subs();

  // 1) résultats validés (au plus 1 envoi toutes les 2 h, entre 8 h et 23 h)
  if (h >= 8 && h <= 22 && Date.now() - (+st.res || 0) > 2 * 3600e3) {
    const { data: W } = await db.from("foot_matches").select("id,home,away,gh,ga,tip,score_hit,result").eq("result", "w").eq("pushed", false).gte("day", ymd(new Date(Date.now() - 2 * 864e5))).limit(200);
    const w = W ?? [];
    if (w.length) {
      const hit = w.find((m: any) => m.score_hit);
      const big = [...w].sort((a: any, b: any) => (+b.tip?.odd || 0) - (+a.tip?.odd || 0))[0];
      if (hit) r.score = await send("score", M.score(`${hit.home} – ${hit.away}`, `${hit.gh}-${hit.ga}`), "/?go=results", () => true, await getS());
      else if (big && +big.tip?.odd >= 1.6) r.win = await send("win", M.win(big.tip.label, (+big.tip.odd).toFixed(2), `${big.home} – ${big.away}`, w.length), "/?go=results", () => true, await getS());
      await db.from("foot_matches").update({ pushed: true }).in("id", w.map((m: any) => m.id));
      if (r.score != null || r.win != null) st.res = Date.now();
    }
  }
  // 2) pronostics du jour : 9 h (heure d'Abidjan = UTC)
  if (h >= 9 && st.daily !== today) {
    const { count } = await db.from("foot_matches").select("id", { count: "exact", head: true }).eq("day", today);
    if (count) r.daily = await send("daily", M.daily(count, we), "/?go=paris", () => true, await getS());
    st.daily = today;
  }
  // 3) loterie : 12 h, pour ceux sans abonnement
  if (h >= 12 && st.lotto !== today) { r.lotto = await send("lotto", M.lotto(), "/?go=lotto", (s) => !s.member, await getS()); st.lotto = today; }
  // 4) rappel d'offre : 18 h, sans abonnement (tous les jours le week-end, sinon un jour sur deux)
  if (h >= 18 && st.promo !== today && (we || now.getUTCDate() % 2 === 0)) {
    const { count } = await db.from("foot_matches").select("id", { count: "exact", head: true }).eq("result", "w").gte("day", ymd(new Date(Date.now() - 7 * 864e5)));
    r.promo = await send("promo", M.promo(count ?? 0), "/?pay=1", (s) => !s.member, await getS()); st.promo = today;
  }
  await db.from("coffre_cfg").upsert({ k: "push_last", v: st });
  return r;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    if (b.a === "tick") {
      if (req.headers.get("x-cron") !== Deno.env.get("COFFRE_CRON")) return out({ error: "cron" }, 401);
      return out(await tick());
    }
    if (b.a === "admin_send" || b.a === "admin_stats") {
      const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
      const { data: { user } } = await db.auth.getUser(jwt);
      if (!user) return out({ error: "auth" }, 401);
      const { data: adm } = await db.from("admins").select("id").eq("id", user.id).maybeSingle();
      if (!adm) return out({ error: "admin" }, 403);
      if (b.a === "admin_stats") { const S = await subs(); return out({ total: S.length, members: S.filter((s) => s.member).length, free: S.filter((s) => !s.member).length }); }
      const t = String(b.title ?? "").slice(0, 80), x = String(b.body ?? "").slice(0, 220);
      if (!t || !x) return out({ error: "texte" }, 400);
      const msg: Msg = {}; LANGS.forEach((l) => msg[l] = [t, x]);
      const tg = b.target === "free" ? (s: Sub) => !s.member : b.target === "members" ? (s: Sub) => !!s.member : () => true;
      return out({ sent: await send("admin", msg, String(b.url ?? "/"), tg) });
    }
    if (b.a === "test") {
      // notification de bienvenue juste après l'activation (un seul appareil)
      const ep = String(b.endpoint ?? "");
      const { data: s } = await db.from("push_subs").select("endpoint,p256dh,auth,user_id,lang").eq("endpoint", ep).maybeSingle();
      if (!s) return out({ error: "sub" }, 404);
      const W: Msg = { fr: ["Alertes activées ✓", "Tu recevras nos scores validés et nos meilleurs signaux."], en: ["Alerts enabled ✓", "You'll get our confirmed scores and best signals."], es: ["Alertas activadas ✓", "Recibirás nuestros marcadores acertados y mejores señales."], pt: ["Alertas ativados ✓", "Você vai receber nossos placares certos e melhores sinais."], de: ["Benachrichtigungen aktiv ✓", "Du erhältst unsere getroffenen Ergebnisse und besten Signale."], it: ["Avvisi attivati ✓", "Riceverai i nostri risultati centrati e i segnali migliori."], ru: ["Уведомления включены ✓", "Ты будешь получать угаданные счета и лучшие сигналы."], tr: ["Bildirimler açık ✓", "Tutan skorlarımızı ve en iyi sinyallerimizi alacaksın."], zh: ["提醒已开启 ✓", "你将收到我们命中的比分和最佳信号。"], hi: ["अलर्ट चालू ✓", "आपको हमारे सही स्कोर और बेहतरीन सिग्नल मिलेंगे।"] };
      return out({ sent: await send("welcome", W, "/", (x) => x.endpoint === ep, [s as Sub]) });
    }
    return out({ error: "action" }, 400);
  } catch (e) { return out({ error: (e as Error).message }, 500); }
});
