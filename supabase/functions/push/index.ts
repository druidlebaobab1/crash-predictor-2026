// OVOFA · notifications push (Web Push, VAPID). Envoie seul : scores validés, grosses cotes gagnées,
// pronostics du jour, rappels pour ceux qui n'ont pas encore d'abonnement. Messages dans la langue de l'abonné.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

type Sub = { endpoint: string; p256dh: string; auth: string; user_id: string | null; lang: string | null; member?: boolean; app?: boolean; dev?: string | null; cnt?: number; cnt_day?: string | null };
const CAP = (s: Sub) => { const d = new Date().getUTCDay(); return s.member ? 3 : (d === 0 || d === 6 ? 20 : 15); }; // abonnés : 3 par jour ; sans abonnement : 15 par jour, 20 le week-end
const used = (s: Sub) => s.cnt_day === new Date().toISOString().slice(0, 10) ? (s.cnt ?? 0) : 0;
type Msg = Record<string, [string, string]>; // lang -> [titre, texte]
const LANGS = ["fr", "en", "es", "pt", "de", "it", "ru", "tr", "zh", "hi"];
const lg = (l: string | null) => { const c = (l || "fr").slice(0, 2).toLowerCase(); return LANGS.includes(c) ? c : "en"; };

// ---------- modèles de messages (10 langues) ----------
const M = {
  recover: (): Msg => ({
    fr: ["🔓 Votre accès OVOFA vous attend", "Débloquez tous les signaux en moins d'une minute 👉"],
    en: ["🔓 Your OVOFA access is waiting", "Unlock all signals in under a minute 👉"],
    es: ["🔓 Tu acceso OVOFA te espera", "Desbloquea todas las señales en menos de un minuto 👉"],
    pt: ["🔓 Seu acesso OVOFA está à espera", "Desbloqueie todos os sinais em menos de um minuto 👉"],
    de: ["🔓 Dein OVOFA-Zugang wartet", "Alle Signale in unter einer Minute freischalten 👉"],
    it: ["🔓 Il tuo accesso OVOFA ti aspetta", "Sblocca tutti i segnali in meno di un minuto 👉"],
    ru: ["🔓 Ваш доступ OVOFA ждёт", "Откройте все сигналы меньше чем за минуту 👉"],
    tr: ["🔓 OVOFA erişimin seni bekliyor", "Tüm sinyalleri bir dakikadan kısa sürede aç 👉"],
    zh: ["🔓 您的 OVOFA 访问权限在等您", "不到一分钟解锁全部信号 👉"],
    hi: ["🔓 आपका OVOFA एक्सेस इंतज़ार कर रहा है", "एक मिनट से कम में सभी सिग्नल अनलॉक करें 👉"],
  }),
  score2: (list: string): Msg => ({
    fr: ["Scores exacts validés ✓", `${list}. Nos scores exacts sont tombés pile.`],
    en: ["Exact scores confirmed ✓", `${list}. Our exact scores were spot on.`],
    es: ["Marcadores exactos acertados ✓", `${list}. Nuestros marcadores exactos fueron perfectos.`],
    pt: ["Placares exatos confirmados ✓", `${list}. Nossos placares exatos acertaram em cheio.`],
    de: ["Exakte Ergebnisse getroffen ✓", `${list}. Unsere exakten Ergebnisse waren genau richtig.`],
    it: ["Risultati esatti centrati ✓", `${list}. I nostri risultati esatti erano perfetti.`],
    ru: ["Точные счета угаданы ✓", `${list}. Наши точные счета совпали.`],
    tr: ["Kesin skorlar tuttu ✓", `${list}. Kesin skor tahminlerimiz tam isabet.`],
    zh: ["准确比分命中 ✓", `${list}。我们的准确比分完全命中。`],
    hi: ["सटीक स्कोर सही ✓", `${list}. हमारे सटीक स्कोर बिल्कुल सही रहे।`],
  }),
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
  win: (lab: string, odd: string, m: string): Msg => ({
    fr: [`Cote ${odd} validée ✓`, `${lab} · ${m}. Validé à l'instant.`],
    en: [`Odds ${odd} won ✓`, `${lab} · ${m}. Confirmed just now.`],
    es: [`Cuota ${odd} ganada ✓`, `${lab} · ${m}. Acertado ahora mismo.`],
    pt: [`Odd ${odd} confirmada ✓`, `${lab} · ${m}. Confirmado agora.`],
    de: [`Quote ${odd} gewonnen ✓`, `${lab} · ${m}. Gerade bestätigt.`],
    it: [`Quota ${odd} vinta ✓`, `${lab} · ${m}. Appena confermato.`],
    ru: [`Коэф. ${odd} сыграл ✓`, `${lab} · ${m}. Только что подтверждено.`],
    tr: [`${odd} oran tuttu ✓`, `${lab} · ${m}. Az önce onaylandı.`],
    zh: [`赔率 ${odd} 命中 ✓`, `${lab} · ${m}。刚刚确认。`],
    hi: [`ऑड्स ${odd} जीते ✓`, `${lab} · ${m}. अभी पुष्टि हुई।`],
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
  promo: (sc: number): Msg => ({
    fr: ["Tes signaux t'attendent 🔓", `${sc >= 2 ? sc + " scores exacts validés aujourd'hui. " : ""}Débloque casino, foot, loterie et trading dès maintenant.`],
    en: ["Your signals are waiting 🔓", `${sc >= 2 ? sc + " exact scores confirmed today. " : ""}Unlock casino, football, lottery and trading now.`],
    es: ["Tus señales te esperan 🔓", `${sc >= 2 ? sc + " marcadores exactos acertados hoy. " : ""}Desbloquea casino, fútbol, lotería y trading ahora.`],
    pt: ["Seus sinais esperam por você 🔓", `${sc >= 2 ? sc + " placares exatos confirmados hoje. " : ""}Desbloqueie cassino, futebol, loteria e trading agora.`],
    de: ["Deine Signale warten 🔓", `${sc >= 2 ? sc + " exakte Ergebnisse heute getroffen. " : ""}Casino, Fußball, Lotto und Trading jetzt freischalten.`],
    it: ["I tuoi segnali ti aspettano 🔓", `${sc >= 2 ? sc + " risultati esatti centrati oggi. " : ""}Sblocca casino, calcio, lotteria e trading ora.`],
    ru: ["Твои сигналы ждут 🔓", `${sc >= 2 ? "Сегодня угадано точных счетов: " + sc + ". " : ""}Открой казино, футбол, лотерею и трейдинг прямо сейчас.`],
    tr: ["Sinyallerin seni bekliyor 🔓", `${sc >= 2 ? "Bugün " + sc + " kesin skor tuttu. " : ""}Casino, futbol, piyango ve trading hemen aç.`],
    zh: ["你的信号在等你 🔓", `${sc >= 2 ? "今日已命中 " + sc + " 个准确比分。" : ""}立即解锁赌场、足球、彩票和交易信号。`],
    hi: ["आपके सिग्नल इंतज़ार में 🔓", `${sc >= 2 ? "आज " + sc + " सटीक स्कोर सही। " : ""}कैसीनो, फ़ुटबॉल, लॉटरी और ट्रेडिंग अभी अनलॉक करें।`],
  }),
  casino: (g: string, x: string): Msg => ({
    fr: [`${g} : signal 🚀`, `Les cotes montent sur ${g} en ce moment. Ouvre l'app pour voir le bon moment.`],
    en: [`${g}: signal 🚀`, `Odds are climbing on ${g} right now. Open the app to see the right moment.`],
    es: [`${g}: señal 🚀`, `Las cuotas suben en ${g} ahora mismo. Abre la app para ver el momento justo.`],
    pt: [`${g}: sinal 🚀`, `As odds estão subindo no ${g} agora. Abra o app para ver o momento certo.`],
    de: [`${g}: Signal 🚀`, `Die Quoten steigen gerade bei ${g}. Öffne die App für den richtigen Moment.`],
    it: [`${g}: segnale 🚀`, `Le quote salgono su ${g} adesso. Apri l'app per il momento giusto.`],
    ru: [`${g}: сигнал 🚀`, `Коэффициенты в ${g} сейчас растут. Открой приложение, чтобы поймать момент.`],
    tr: [`${g}: sinyal 🚀`, `${g} oranları şu an yükseliyor. Doğru anı görmek için uygulamayı aç.`],
    zh: [`${g}：信号 🚀`, `${g} 赔率正在上升。打开应用查看最佳时机。`],
    hi: [`${g}: सिग्नल 🚀`, `${g} पर अभी ऑड्स बढ़ रहे हैं। सही समय देखने के लिए ऐप खोलें।`],
  }),
  trading: (): Msg => ({
    fr: ["Signaux trading à jour 📈", "Bitcoin, or, EUR/USD… achat ou vente : notre avis du jour est prêt."],
    en: ["Trading signals updated 📈", "Bitcoin, gold, EUR/USD… buy or sell: today's call is ready."],
    es: ["Señales de trading actualizadas 📈", "Bitcoin, oro, EUR/USD… compra o venta: nuestra opinión de hoy está lista."],
    pt: ["Sinais de trading atualizados 📈", "Bitcoin, ouro, EUR/USD… compra ou venda: nossa análise de hoje está pronta."],
    de: ["Trading-Signale aktualisiert 📈", "Bitcoin, Gold, EUR/USD… Kauf oder Verkauf: unsere Einschätzung ist bereit."],
    it: ["Segnali trading aggiornati 📈", "Bitcoin, oro, EUR/USD… acquisto o vendita: la nostra analisi di oggi è pronta."],
    ru: ["Торговые сигналы обновлены 📈", "Биткоин, золото, EUR/USD… покупка или продажа: наш прогноз на сегодня готов."],
    tr: ["Trading sinyalleri güncellendi 📈", "Bitcoin, altın, EUR/USD… al ya da sat: bugünkü görüşümüz hazır."],
    zh: ["交易信号已更新 📈", "比特币、黄金、EUR/USD……买入还是卖出：今日观点已就绪。"],
    hi: ["ट्रेडिंग सिग्नल अपडेट 📈", "Bitcoin, सोना, EUR/USD… खरीदें या बेचें: आज की राय तैयार है।"],
  }),
  evening: (n: number): Msg => ({
    fr: ["Les matchs du soir sont analysés ⚽", `${n} matchs ce soir : notre conseil et le score exact sont prêts.`],
    en: ["Tonight's matches are analysed ⚽", `${n} matches tonight: our tip and the exact score are ready.`],
    es: ["Los partidos de esta noche están analizados ⚽", `${n} partidos esta noche: nuestro consejo y el marcador exacto están listos.`],
    pt: ["Os jogos da noite foram analisados ⚽", `${n} jogos hoje à noite: nossa dica e o placar exato estão prontos.`],
    de: ["Die Abendspiele sind analysiert ⚽", `${n} Spiele heute Abend: unser Tipp und das exakte Ergebnis sind bereit.`],
    it: ["Le partite di stasera sono analizzate ⚽", `${n} partite stasera: il nostro consiglio e il risultato esatto sono pronti.`],
    ru: ["Вечерние матчи разобраны ⚽", `${n} матчей сегодня вечером: наш совет и точный счёт готовы.`],
    tr: ["Akşam maçları analiz edildi ⚽", `Bu akşam ${n} maç: tavsiyemiz ve kesin skor hazır.`],
    zh: ["今晚比赛已分析 ⚽", `今晚 ${n} 场比赛：我们的建议和准确比分已就绪。`],
    hi: ["शाम के मैच विश्लेषित ⚽", `आज शाम ${n} मैच: हमारी टिप और सटीक स्कोर तैयार।`],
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
  const data: any[] = [];
  for (let i = 0; i < 200; i++) { const { data: d } = await db.from("push_subs").select("endpoint,p256dh,auth,user_id,lang,dev,app,cnt,cnt_day").lt("fails", 5).order("created_at").range(i * 1000, i * 1000 + 999); data.push(...(d ?? [])); if (!d || d.length < 1000) break; }
  // une seule voie par personne : si elle a l'application avec les alertes, on ne passe plus par Chrome
  const A = (data ?? []) as Sub[];
  const hasApp = new Set(A.filter((s) => s.app).flatMap((s) => [s.user_id, s.dev].filter(Boolean) as string[]));
  const S = A.filter((s) => s.app || !((s.user_id && hasApp.has(s.user_id)) || (s.dev && hasApp.has(s.dev))));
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
  const today = new Date().toISOString().slice(0, 10);
  const L = (S ?? await subs()).filter(filter).filter((s) => kind === "admin" || kind === "welcome" || kind === "recover" || kind === "fete" || used(s) < CAP(s));
  let ok = 0;
  for (let i = 0; i < L.length; i += 50) {
    await Promise.all(L.slice(i, i + 50).map(async (s) => {
      const [title, body] = msg[lg(s.lang)] ?? msg.en;
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title, body, url, tag: kind }), { TTL: 6 * 3600, urgency: "normal" });
        ok++; const n = kind === "fete" ? used(s) : used(s) + 1; s.cnt = n; s.cnt_day = today;
        await db.from("push_subs").update({ last_ok: new Date().toISOString(), fails: 0, ...(kind === "welcome" || kind === "fete" ? {} : { cnt: n, cnt_day: today }) }).eq("endpoint", s.endpoint);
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

  // fuseau de chaque personne (pays du profil ; sinon heure de Côte d'Ivoire = UTC)
  const TZ: Record<string, number> = { BJ: 1, NG: 1, CM: 1, GA: 1, CG: 1, CD: 1, TD: 1, NE: 1, CF: 1, GQ: 1, AO: 1, MA: 1, TN: 1, DZ: 1, FR: 1, BE: 1, CH: 1, DE: 1, IT: 1, ES: 1, ZA: 2, RW: 2, BI: 2, ZM: 2, MW: 2, MZ: 2, ZW: 2, EG: 2, KE: 3, TZ: 3, UG: 3, ET: 3, MG: 3, KM: 3, DJ: 3 };
  const all0 = await getS(), cc: Record<string, string> = {};
  { const ids0 = [...new Set(all0.map((s) => s.user_id).filter(Boolean))] as string[];
    for (let i = 0; i < ids0.length; i += 500) { const { data: p } = await db.from("profiles").select("id,country").in("id", ids0.slice(i, i + 500)); (p ?? []).forEach((x: any) => cc[x.id] = String(x.country || "").toUpperCase()); } }
  const offOf = (s: Sub) => TZ[cc[s.user_id ?? ""] ?? ""] ?? 0;
  const lt = (o: number) => new Date(Date.now() + o * 3600e3);
  const awake = (s: Sub) => { const hh = lt(offOf(s)).getUTCHours(); return hh >= 10 && hh < 22; };

  // 1) À L'INSTANT : uniquement les scores exacts validés, envoyés à ceux pour qui il est entre 10 h et 22 h
  const { data: W } = await db.from("foot_matches").select("id,home,away,gh,ga,tip,score_hit,updated_at").eq("result", "w").eq("pushed", false).limit(300);
  const w = (W ?? []) as any[], hits = w.filter((m) => m.score_hit && Date.now() - Date.parse(m.updated_at) < 3 * 3600e3);
  if (hits.length === 1) { const m = hits[0]; r.score = await send("score", M.score(`${m.home} – ${m.away}`, `${m.gh}-${m.ga}`), `/?go=paris&t=s&m=${m.id}`, awake, all0); }
  else if (hits.length > 1) r.score = await send("score", M.score2(hits.slice(0, 3).map((m) => `${m.home} ${m.gh}-${m.ga} ${m.away}`).join(" · ")), `/?go=paris&t=s&m=${hits[0].id}`, awake, all0);
  if (w.length) await db.from("foot_matches").update({ pushed: true }).in("id", w.map((m) => m.id));

  // 1b) RELANCE : chaque non-abonné reçoit 3 notifications en tout (une à 10 h, 14 h et 19 h, heure de son pays), puis plus jamais
  try {
    const TZ: Record<string, number> = { BJ: 1, NG: 1, CM: 1, GA: 1, CG: 1, CD: 1, TD: 1, NE: 1, CF: 1, GQ: 1, AO: 1, MA: 1, TN: 1, DZ: 1, FR: 1, BE: 1, CH: 1, DE: 1, IT: 1, ES: 1, ZA: 2, RW: 2, BI: 2, ZM: 2, MW: 2, MZ: 2, ZW: 2, EG: 2, KE: 3, TZ: 3, UG: 3, ET: 3, MG: 3, KM: 3, DJ: 3 };
    const all = await getS(), ids = [...new Set(all.map((s) => s.user_id).filter(Boolean))] as string[], cc: Record<string, string> = {};
    for (let i = 0; i < ids.length; i += 500) { const { data: p } = await db.from("profiles").select("id,country").in("id", ids.slice(i, i + 500)); (p ?? []).forEach((x: any) => cc[x.id] = String(x.country || "").toUpperCase()); }
    const rec: Record<string, any> = {};
    for (let i = 0; i < 200; i++) { const { data: RS } = await db.from("push_subs").select("endpoint,rec_n,rec_key").lt("rec_n", 3).order("created_at").range(i * 1000, i * 1000 + 999); (RS ?? []).forEach((x: any) => rec[x.endpoint] = x); if (!RS || RS.length < 1000) break; }
    const now2 = new Date(), L: Sub[] = [], keys: Record<string, string> = {};
    for (const s of all) {
      const q = rec[s.endpoint]; if (!q || s.member) continue;
      const lt = new Date(now2.getTime() + (TZ[cc[s.user_id ?? ""] ?? ""] ?? 0) * 3600e3), lh = lt.getUTCHours();
      const slot = lh === 10 ? "a" : lh === 14 ? "b" : lh === 19 ? "c" : ""; if (!slot) continue;
      const key = lt.toISOString().slice(0, 10) + slot; if (q.rec_key === key) continue;
      L.push(s); keys[s.endpoint] = key;
    }
    if (L.length) {
      r.recover = await send("recover", M.recover(), "/?pay=1", () => true, L);
      for (const s of L) await db.from("push_subs").update({ rec_n: (rec[s.endpoint].rec_n ?? 0) + 1, rec_key: keys[s.endpoint] }).eq("endpoint", s.endpoint);
    }
  } catch (_) { /* la relance ne doit jamais bloquer le reste */ }


  // 2) PROGRAMME DU JOUR, à l'heure de chaque pays, de 10 h à 22 h :
  // non-abonnés 15 par jour (20 le week-end) ; abonnés : seulement les pronostics du matin et les scores validés (3 max)
  const BF = [["Les pronostics du jour sont prêts ⚽","Notre conseil et le score exact t'attendent sur OVOFA."],["Nouveaux signaux casino 🎰","Les signaux du moment sont en ligne. Viens voir !"],["Ce soir, gros matchs 🔥","Découvre nos pronostics avant le coup d'envoi."],["Ton accès VIP t'attend 👑","Débloque les scores exacts et tous les signaux dès maintenant."],["Les gagnants sont sur OVOFA 🏆","Rejoins les membres qui suivent nos pronostics chaque jour."],["Nouveaux numéros de loterie 🎱","Les numéros du jour sont disponibles pour ton pays."],["Signal trading du jour 📈","Crypto, or et forex : nos signaux sont en ligne."],["Score exact du jour ⚽","Notre score exact est prêt. Ne le rate pas !"],["Ça bouge en direct 📡","Suis les matchs en direct et nos pronostics sur OVOFA."],["Ne parie plus au hasard 🎯","Nos analyses du jour sont prêtes pour toi."],["Les membres VIP sont déjà prêts 💎","Rejoins-les et débloque tous les pronostics."],["Le week-end du foot commence ⚽","Les meilleurs matchs et nos pronostics t'attendent."]];
  const BE = [["Today's predictions are ready ⚽","Our tip and the exact score are waiting for you on OVOFA."],["New casino signals 🎰","The latest signals are live. Come and see!"],["Big matches tonight 🔥","Check our predictions before kick-off."],["Your VIP access is waiting 👑","Unlock exact scores and all signals now."],["Winners are on OVOFA 🏆","Join the members who follow our predictions every day."],["New lottery numbers 🎱","Today's numbers are ready for your country."],["Today's trading signal 📈","Crypto, gold and forex: our signals are live."],["Today's exact score ⚽","Our exact score is ready. Don't miss it!"],["Live action now 📡","Follow live matches and our predictions on OVOFA."],["Stop betting on luck 🎯","Today's analysis is ready for you."],["VIP members are ready 💎","Join them and unlock every prediction."],["Football weekend is here ⚽","The best matches and our predictions are waiting."]];
  const BU = ["/?go=paris","/?go=casino","/?go=paris","/?pay=1","/?go=paris","/?go=lotto","/?go=trading","/?go=paris","/?go=live","/?go=paris","/?pay=1","/?go=paris"];
  const CG = ["Aviator", "Lucky Jet", "Crash", "JetX"], pick = () => CG[Math.floor(Math.random() * CG.length)];
  const { count: nDay } = await db.from("foot_matches").select("id", { count: "exact", head: true }).eq("day", today);
  const { count: nEve } = await db.from("foot_matches").select("id", { count: "exact", head: true }).eq("day", today).gte("kickoff", new Date().toISOString());
  const base: [string, string][] = [["10:00","daily"],["11:00","b"],["12:00","lotto"],["13:00","b"],["14:00","casino"],["15:00","b"],["16:00","trading"],["16:30","b"],["17:00","b"],["18:00","promo"],["19:00","evening"],["20:00","b"],["20:30","b"],["21:00","casino"],["21:30","b"]];
  const wk: [string, string][] = [["11:30","b"],["13:30","b"],["15:30","b"],["17:30","b"],["19:30","b"]];
  // Prix des fêtes : 6 par jour (calme / agressif en alternance), sans abonnement, jusqu'au 31/12 inclus, hors quota habituel
  const FETE = ymd(now) <= "2026-12-31";
  const FC: Msg = { fr: ["✨ Meilleur prix de l'année sur OVOFA", "Pour les fêtes : Essentiel → 7,99 $ (≈ 4 795 FCFA) · Élite → 15,99 $ (≈ 9 595 FCFA). Profite avant que ça double. C'est le bon moment pour commencer."], en: ["✨ Best price of the year on OVOFA", "For the holidays: Essential → $7.99 · Elite → $15.99. Grab it before it doubles. It's the right time to start."], es: ["✨ El mejor precio del año en OVOFA", "Por las fiestas: Esencial → 7,99 $ · Élite → 15,99 $. Aprovecha antes de que se duplique. Es el momento de empezar."], pt: ["✨ Melhor preço do ano na OVOFA", "Para as festas: Essencial → 7,99 $ · Elite → 15,99 $. Aproveite antes que dobre. É o momento certo para começar."], de: ["✨ Bester Preis des Jahres bei OVOFA", "Zu den Feiertagen: Essentiel → 7,99 $ · Elite → 15,99 $. Jetzt nutzen, bevor es sich verdoppelt. Der richtige Moment zum Starten."], it: ["✨ Il miglior prezzo dell'anno su OVOFA", "Per le feste: Essenziale → 7,99 $ · Élite → 15,99 $. Approfittane prima che raddoppi. È il momento giusto per iniziare."], ru: ["✨ Лучшая цена года на OVOFA", "К праздникам: Essentiel → 7,99 $ · Élite → 15,99 $. Успей, пока цена не удвоилась. Самое время начать."], tr: ["✨ OVOFA'da yılın en iyi fiyatı", "Bayram için: Essentiel → 7,99 $ · Élite → 15,99 $. İki katına çıkmadan yararlan. Başlamak için doğru zaman."], zh: ["✨ OVOFA 年度最低价", "节日特价：基础版 → 7.99 $ · 精英版 → 15.99 $。趁价格翻倍前抓紧。现在正是开始的好时机。"], hi: ["✨ OVOFA पर साल की सबसे अच्छी कीमत", "त्योहारों के लिए: Essentiel → 7.99 $ · Élite → 15.99 $। दोगुना होने से पहले फायदा उठाएँ। शुरू करने का सही समय।"] };
  const FA: Msg = { fr: ["⚡ Ce prix ne restera pas", "OVOFA a baissé ses prix pour les fêtes : Essentiel → 7,99 $ (≈ 4 795 FCFA). Profites-en avant que ça redevienne difficile à t'offrir."], en: ["⚡ This price won't last", "OVOFA cut its prices for the holidays: Essential → $7.99. Grab it before it gets hard to afford again."], es: ["⚡ Este precio no durará", "OVOFA bajó sus precios por las fiestas: Esencial → 7,99 $. Aprovecha antes de que vuelva a ser difícil pagarlo."], pt: ["⚡ Este preço não vai durar", "A OVOFA baixou os preços para as festas: Essencial → 7,99 $. Aproveite antes que volte a ficar difícil pagar."], de: ["⚡ Dieser Preis bleibt nicht", "OVOFA hat die Preise zu den Feiertagen gesenkt: Essentiel → 7,99 $. Jetzt zugreifen, bevor es wieder schwer bezahlbar wird."], it: ["⚡ Questo prezzo non durerà", "OVOFA ha abbassato i prezzi per le feste: Essenziale → 7,99 $. Approfittane prima che torni difficile permetterselo."], ru: ["⚡ Эта цена не продержится", "OVOFA снизила цены к праздникам: Essentiel → 7,99 $. Успей, пока это снова не стало дорого."], tr: ["⚡ Bu fiyat kalmayacak", "OVOFA bayram için fiyatları düşürdü: Essentiel → 7,99 $. Tekrar pahalı olmadan yararlan."], zh: ["⚡ 这个价格不会持久", "OVOFA 节日降价：基础版 → 7.99 $。趁还买得起，赶紧行动。"], hi: ["⚡ यह कीमत नहीं रहेगी", "OVOFA ने त्योहारों के लिए दाम घटाए: Essentiel → 7.99 $। फिर से महँगा होने से पहले फायदा उठाएँ।"] };
  const fete: [string, string][] = FETE ? [["10:20","f"],["12:20","f"],["14:20","f"],["16:20","f"],["18:20","f"],["21:20","f"]] : [];
  const groups: Record<number, Sub[]> = {}; for (const s of all0) (groups[offOf(s)] ??= []).push(s);
  for (const k of Object.keys(st)) if (k.startsWith("p_") && !k.includes(today) && !k.includes(ymd(new Date(Date.now() - 864e5))) && !k.includes(ymd(new Date(Date.now() + 864e5)))) delete st[k];
  for (const o of Object.keys(groups).map(Number)) {
    const L0 = groups[o], t = lt(o), ld = ymd(t), mins = t.getUTCHours() * 60 + t.getUTCMinutes(), wd = t.getUTCDay(), wkd = wd === 0 || wd === 6;
    const plan = (wkd ? [...base, ...wk, ...fete] : [...base, ...fete]).sort((a, b) => a[0].localeCompare(b[0]));
    let bi = 0, fi = 0;
    for (const [hm, kind] of plan) {
      const sm = +hm.slice(0, 2) * 60 + +hm.slice(3); const myB = kind === "b" ? bi++ : -1; const myF = kind === "f" ? fi++ : -1;
      if (mins < sm || mins >= sm + 30) continue;
      const key = `p_${ld}_${o}_${hm}`; if (st[key]) continue; st[key] = 1;
      const nm = (s: Sub) => !s.member;
      if (kind === "f") { r[key] = await send("fete", myF % 2 ? FA : FC, "/?pay=1", nm, L0); continue; }
      if (kind === "daily") { if (nDay) r[key] = await send("daily", M.daily(nDay, wkd), "/?go=paris", () => true, L0); }
      else if (kind === "lotto") r[key] = await send("lotto", M.lotto(), "/?go=lotto", nm, L0);
      else if (kind === "casino") r[key] = await send("casino", M.casino(pick(), ""), "/?go=casino", nm, L0);
      else if (kind === "trading") r[key] = await send("trading", M.trading(), "/?go=trading", nm, L0);
      else if (kind === "promo") r[key] = await send("promo", M.promo(0), "/?pay=1", nm, L0);
      else if (kind === "evening") { if ((nEve ?? 0) >= 5) r[key] = await send("evening", M.evening(nEve!), "/?go=paris", nm, L0); else { const i = 2; const msg: Msg = {}; LANGS.forEach((l) => msg[l] = (l === "fr" ? BF : BE)[i] as [string, string]); r[key] = await send("boost", msg, BU[i], nm, L0); } }
      else { const pool = BF.map((_, i) => i).filter((i) => i !== 11 || wkd), i = pool[(myB + t.getUTCDate()) % pool.length]; const msg: Msg = {}; LANGS.forEach((l) => msg[l] = (l === "fr" ? BF : BE)[i] as [string, string]); r[key] = await send("boost", msg, BU[i], nm, L0); }
    }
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
      if (b.target === "me") return out({ sent: await send("admin", msg, String(b.url ?? "/"), (s) => s.user_id === user.id) });
      const T = String(b.target ?? "all"), FRL = (s: Sub) => (s.lang || "fr") === "fr", tg = T === "free_fr" ? (s: Sub) => !s.member && FRL(s) : T === "free_other" ? (s: Sub) => !s.member && !FRL(s) : T === "free" ? (s: Sub) => !s.member : T === "members" ? (s: Sub) => !!s.member : T === "fr" ? (s: Sub) => (s.lang || "fr") === "fr" : T === "other" ? (s: Sub) => (s.lang || "fr") !== "fr" : T.startsWith("u:") ? (s: Sub) => s.user_id === T.slice(2) : () => true;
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
