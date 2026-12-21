CREATE OR REPLACE FUNCTION public.auto_reply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b text := lower(coalesce(new.body,''));
  r text; k text; en boolean; pl text; p json; e numeric; l numeric; ef int; lf int; nm text;
  v text[]; g text[]; ne int; nf int; x text; st int; n int; pu timestamptz; mem boolean;
begin
  if new.from_admin then return new; end if;
  select lang, pseudo into pl, nm from profiles where id = new.user_id;
  -- langue : celle dans laquelle la personne écrit (on compte les mots anglais et français)
  ne := (select count(*) from regexp_matches(b, '\m(i|you|the|is|are|am|my|me|it|what|how|why|when|where|can|do|does|this|that|have|has|not|and|to|for|with|please|thanks|thank|hello|hi|hey|price|pay|paid|money|win|work|works|real|good|ok|yes|want|need|help|sir|bro)\M', 'g'));
  nf := (select count(*) from regexp_matches(b, '\m(je|j|tu|vous|il|on|le|la|les|un|une|des|est|c|ça|ca|sa|pas|pour|avec|comment|pourquoi|quoi|quand|combien|bonjour|bonsoir|salut|merci|oui|non|mon|ma|mes|moi|svp|stp|payer|gagner|vrai|fiable|aide|veux|peux|frère)\M', 'g'));
  en := case when ne > nf then true when nf > ne then false
    else coalesce((select bool_or(m.body ~* '\m(the|you|is|what|how|hello|thanks)\M') from (select body from messages where user_id = new.user_id and not from_admin and id <> new.id order by created_at desc limit 3) m), coalesce(pl,'fr') <> 'fr') end;
  p := price_now(); e := coalesce((p->>'e')::numeric,8); l := coalesce((p->>'l')::numeric,15);
  ef := ceil(e*600/5.0)*5; lf := ceil(l*600/5.0)*5;

  k := case
    when b ~ '(d[ée]j[aà].{0,25}(pay|d[ée]p|envoy|transf)|pas (encore )?(re[çc]u|activ)|pas activ|n.est pas activ|already paid|i paid|i have paid|not (yet )?(activated|received)|still locked)' then 'paid'
    when b ~ '(fiable|100 ?%|r[ée]el|vrai|preuve|arnaque|escro|gagner|perdre|perd|perte|garanti|s[ûu]r |exact.{0,15}(valid|vrai)|se valide|reliable|legit|real|proof|scam|guarantee|win|lose|accurate)' then 'trust'
    when b ~ '(prix|combien|co[ûu]te|tarif|abonn|formule|mois|3000|5 ?€|10 ?\$|price|cost|how much|plan|subscri|monthly)' then 'price'
    when b ~ '(paie|paye|payer|paiement|wave|orange|mtn|momo|moov|mobile money|crypto|usdt|carte|d[ée]bloq|pay|payment|unlock)' then 'pay'
    when b ~ '(code|mot de passe|password|connect|connex|identifiant|inscri|compte|login|sign ?up|log ?in|account|otp)' then 'login'
    when b ~ '(t[ée]l[ée]charg|install|application|download|apk|play ?store|app store)' then 'app'
    when b ~ '(fifa|e-?foot|virtuel|virtual)' then 'fifa'
    when b ~ '(sert [àa] quoi|c.est quoi|vous faites quoi|comment [çc]a marche|comment sa marche|what is|what do|how does|how it works|explain)' then 'what'
    when b ~ '(aviator|crash|lucky|apple|chicken|mines|plinko|casino|jeu|jeux|signal|position|game|games)' then 'casino'
    when b ~ '(score|match|coupon|pari|paris|foot|sport|pronos|pr[ée]di|analys|aujourd|demain|basket|bet|tip|today|tomorrow|football|odds)' then 'foot'
    when b ~ '(loto|loterie|euromillion|keno|powerball|num[ée]ro|lottery|lotto)' then 'loto'
    when b ~ '(trading|btc|bitcoin|forex|gold|xau|eth|crypto signal)' then 'trading'
    when b ~ '(merci|thank|thx|cool|super|top|g[ée]nial|parfait)' and length(b) < 40 then 'thanks'
    when b ~ '(h[ée]sit|peur|doute|pas s[ûu]r|je sais pas|r[ée]fl[ée]chi|plus tard|pas d.argent|pas les moyens|cher|trop cher|afraid|doubt|not sure|later|expensive|no money)' then 'doubt'
    when b ~ '(d[ée]butant|jamais jou[ée]|comment jouer|aide|aidez|help|beginner|never played|how to play)' then 'help'
    when b ~ '(quand|heure|[àa] quelle heure|chaque jour|tous les jours|when|what time|every day|daily)' then 'when'
    when b ~ '^\W*(ok|oui|d.accord|dac|okay|yes|yeah|ça marche|ca marche)\W*$' then 'ok'
    when b ~ '^\W*(salut|bonjour|bonsoir|cc|coucou|slt|bjr|hello|hi|hey|yo|good (morning|evening))\W*$' then 'hello'
    else null end;


  select premium_until into pu from profiles where id = new.user_id;
  mem := pu is not null and pu > now();
  if mem and k in ('price','pay') then k := 'member'; end if;

  if en then v := case k
    when 'thanks' then array['You''re welcome 😊 We''re here for you.','With pleasure 🙌 Good luck!','Anytime 💪 Enjoy OVOFA!']
    when 'doubt' then array['I understand 😊 Start with one month to see for yourself, it''s simple and fast.','Take your time 🙏 When you''re ready, everything opens in one minute in « Pricing ».','No stress 😊 Many members started just like you, and today they play every day with us 💪']
    when 'help' then array['No problem, we''ll guide you 🙌 Once a member, everything is explained in each section.','It''s very simple: you open a section, you get your signal, you play. That''s it ✅','Ask me anything, I''m here to help 😊']
    when 'when' then array['Signals and predictions are updated every day, morning to night 🔥','Every day, new matches and signals are ready for you ⚽','All day long: open OVOFA when you want, everything is up to date ✅']
    when 'ok' then array['Perfect 👍 Tap « Pricing » when you''re ready.','Great 😊 We''re here if you need anything.','Super 💪 See you on OVOFA!']
    when 'hello' then array['Hello' || coalesce(' ' || nm, '') || ' 👋 Welcome to OVOFA! Ask me anything about the subscription, football predictions, casino signals or the lottery.',
                            'Hi' || coalesce(' ' || nm, '') || ' 😊 Happy to see you on OVOFA. What would you like to know?']
    when 'what' then array['OVOFA gives you every day: football predictions with odds and exact scores, casino signals (Aviator, crash games…), lottery numbers for 20+ countries and trading signals (crypto, forex, gold). 🔥',
                           'Every day on OVOFA: the best football picks, exact scores, casino signals, lottery numbers and trading signals, all in one place. 💪']
    when 'trust' then array['Yes, OVOFA is serious 💪 Members use it every day and it works. You can join with peace of mind ✅',
      'You can trust us 🤝 Our team works every day to give you the best picks. Everything is ready for you.',
      'OVOFA is real and serious ✅ Thousands of players follow us. Join and see for yourself 🔥',
      'Don''t worry 😊 Everything works well: once you''re a member, you get your signals right away.',
      'Many players win with 2 or 3 of our matches a day. That''s how you grow, step by step 💪']
    when 'price' then array['Essential: ' || e || ' $ per month. Elite: ' || l || ' $ per month (football + basketball, hockey, handball, volleyball, rugby, win alerts, priority support). 3 months = −10 %, 12 months = −25 %. Tap « Pricing » to choose. 🔓',
                            'Access starts at ' || e || ' $ per month, and Elite is ' || l || ' $ with every sport. Save 25 % with 12 months. Tap « Pricing »! 👉']
    when 'pay' then array['To subscribe: tap « Pricing », choose your plan and duration, then Mobile Money or crypto. Your access opens by itself within a few minutes. 🔓',
                          'Easy: « Pricing » → your plan → Mobile Money or crypto. It takes less than a minute and everything unlocks automatically. 👉']
    when 'member' then array['Your subscription is active ✅ Everything is unlocked: Bets, Casino, Lottery and Trading. Enjoy! 🔥',
                             'You are a member ✅ All signals and predictions are open for you. Good luck today! 💪']
    when 'paid' then array['If you paid through the OVOFA payment page, your access opens by itself within a few minutes: close the site and open it again. Still locked? Send the payment reference or a screenshot here and we check it right away.',
                           'Thanks! Send us the payment reference or a screenshot here and we check it right away. ✅']
    when 'login' then array['Your sign-up code arrives by e-mail within a minute; also check your spam folder. Once logged in, you stay logged in on your phone.',
                            'Check your e-mail (and the spam folder): the code arrives in under a minute. 📩']
    when 'app' then array['No download needed: open ovofa.com in your browser, then add it to your home screen. It opens like an app. 📲']
    when 'fifa' then array['We cover real matches only, not virtual football (FIFA, e-football). ⚽']
    when 'casino' then array['Open a game, then tap « Get my position ». Bet the advised amount and cash out at the target. 🎰',
                             'The casino signals are in the Casino section: pick your game and get your position in one tap. 🔥']
    when 'foot' then array['Today''s predictions are in Bets: our advice, odds and exact score for each match ⚽',
      'Today''s matches are ready in Bets 🔥 Pick 2 or 3 and play calmly.',
      'New football picks every day in Bets, for the biggest leagues ⚽💪']
    when 'loto' then array['The numbers of the day update automatically in the Lottery section, for 20+ countries. 🎟️']
    when 'trading' then array['Trading signals (crypto, forex, gold) update live in the Trading section. 📈']
    end;
  else v := case k
    when 'thanks' then array['Avec plaisir 😊 On est là pour toi.','De rien 🙌 Bonne chance !','Toujours là pour toi 💪 Profite bien d''OVOFA !']
    when 'doubt' then array['Je comprends 😊 Commence avec un mois pour voir par toi-même, c''est simple et rapide.','Prends ton temps 🙏 Quand tu es prêt, tout s''ouvre en une minute dans « Tarifs ».','Pas de stress 😊 Beaucoup de membres ont commencé comme toi, et aujourd''hui ils jouent chaque jour avec nous 💪']
    when 'help' then array['Pas de souci, on te guide 🙌 Une fois membre, tout est expliqué dans chaque rubrique.','C''est très simple : tu ouvres une rubrique, tu reçois ton signal, tu joues. C''est tout ✅','Pose-moi toutes tes questions, je suis là pour t''aider 😊']
    when 'when' then array['Les signaux et pronostics sont mis à jour chaque jour, du matin au soir 🔥','Chaque jour, de nouveaux matchs et signaux t''attendent ⚽','Toute la journée : ouvre OVOFA quand tu veux, tout est à jour ✅']
    when 'ok' then array['Parfait 👍 Touche « Tarifs » quand tu es prêt.','Super 😊 On est là si tu as besoin.','Top 💪 À tout de suite sur OVOFA !']
    when 'hello' then array['Bonjour' || coalesce(' ' || nm, '') || ' 👋 Bienvenue sur OVOFA ! Pose-moi ta question sur l''abonnement, les pronostics foot, les signaux casino ou la loterie.',
                            'Salut' || coalesce(' ' || nm, '') || ' 😊 Content de te voir sur OVOFA. Qu''est-ce que tu veux savoir ?']
    when 'what' then array['OVOFA te donne chaque jour : des pronostics foot avec cotes et scores exacts, des signaux casino (Aviator, crash…), les numéros de loterie de plus de 20 pays et des signaux de trading (crypto, forex, or). 🔥',
                           'Chaque jour sur OVOFA : les meilleurs pronostics foot, les scores exacts, les signaux casino, la loterie et le trading, tout au même endroit. 💪']
    when 'trust' then array['Oui, OVOFA est sérieux 💪 Nos membres l''utilisent chaque jour et ça marche. Tu peux y aller tranquille ✅',
      'Tu peux nous faire confiance 🤝 Notre équipe travaille chaque jour pour te donner les meilleurs choix. Tout est prêt pour toi.',
      'OVOFA est réel et sérieux ✅ Des milliers de joueurs nous suivent. Rejoins-nous et vois par toi-même 🔥',
      'Pas d''inquiétude 😊 Tout fonctionne bien : dès que tu es membre, tu reçois tes signaux tout de suite.',
      'Beaucoup de joueurs gagnent avec 2 ou 3 de nos matchs par jour. C''est comme ça qu''on avance, petit à petit 💪',
      'On est là pour toi tous les jours 🙌 Tu poses ta question, on te répond. Tout va bien se passer ✅']
    when 'price' then array['Essentiel : ' || e || ' $ par mois (≈ ' || ef || ' FCFA). Élite : ' || l || ' $ par mois (≈ ' || lf || ' FCFA), avec foot et basket, hockey, handball, volley, rugby, alertes de gains et support prioritaire. 3 mois = −10 %, 12 mois = −25 %. Touche « Tarifs » pour choisir. 🔓',
                            'L''accès commence à ' || ef || ' FCFA par mois, et l''Élite à ' || lf || ' FCFA avec tous les sports. Avec 12 mois, tu économises 25 %. Touche « Tarifs » ! 👉']
    when 'pay' then array['Pour t''abonner : touche « Tarifs », choisis ta formule et ta durée, puis Mobile Money (Wave, Orange, MTN, Moov…) ou crypto. Ton accès s''ouvre tout seul en quelques minutes. 🔓',
                          'C''est simple : « Tarifs » → ta formule → Mobile Money ou crypto. Ça prend moins d''une minute et tout se débloque automatiquement. 👉']
    when 'member' then array['Ton abonnement est actif ✅ Tout est débloqué : Paris, Casino, Loterie et Trading. Bonne chance ! 🔥',
                             'Tu es membre ✅ Tous les signaux et pronostics sont ouverts pour toi. Bonne journée de jeu ! 💪']
    when 'paid' then array['Si tu as payé sur la page de paiement OVOFA, ton accès s''ouvre tout seul en quelques minutes : ferme le site puis rouvre-le. Toujours bloqué ? Envoie ici la référence du paiement ou une capture, on vérifie tout de suite.',
                           'Merci ! Envoie-nous ici la référence du paiement ou une capture, on vérifie tout de suite. ✅']
    when 'login' then array['Le code d''inscription arrive par e-mail en moins d''une minute ; regarde aussi dans les spams. Une fois connecté, tu restes connecté sur ton téléphone.',
                            'Regarde tes e-mails (et les spams) : le code arrive en moins d''une minute. 📩']
    when 'app' then array['Pas besoin de télécharger : ouvre ovofa.com dans ton navigateur, puis ajoute-le à ton écran d''accueil. Il s''ouvre comme une application. 📲']
    when 'fifa' then array['Nous couvrons uniquement les vrais matchs, pas le foot virtuel (FIFA, e-football). ⚽']
    when 'casino' then array['Ouvre un jeu puis touche « Obtenir ma position ». Mise le montant conseillé et encaisse à l''objectif. 🎰',
                             'Les signaux casino sont dans la rubrique Casino : choisis ton jeu et reçois ta position en un clic. 🔥']
    when 'foot' then array['Les pronostics du jour sont dans la rubrique Paris : notre conseil, la cote et le score exact pour chaque match ⚽',
      'Les matchs du jour sont prêts dans Paris 🔥 Prends-en 2 ou 3 et joue tranquille.',
      'Chaque jour, de nouveaux pronostics foot dans Paris, sur les plus grands championnats ⚽💪']
    when 'loto' then array['Les numéros du jour se mettent à jour automatiquement dans la rubrique Loterie, pour plus de 20 pays. 🎟️']
    when 'trading' then array['Les signaux de trading (crypto, forex, or) se mettent à jour en direct dans la rubrique Trading. 📈']
    end;
  end if;

  -- réservoir de réponses générales : le bot répond tant que la personne écrit, sans jamais se répéter
  g := case when mem and en then array['Enjoy your signals today 🔥',
    'We''re here if you need anything 😊',
    'New predictions are waiting in Bets ⚽',
    'Good luck with today''s matches 💪',
    'Thanks for being with us 🙌 You''re part of the OVOFA family.',
    'Have a look at Casino and Lottery too 🎰🎟️',
    'Play calmly and enjoy 👍','You can extend your subscription anytime from your profile, nothing lost 😉','Glad to have you with us 😊 Have a great day!','You''re making the right choices 💪 Keep it up.','We think of you every morning while preparing the signals ☀️',
    'We prepare the best for our members every day ✅']
            when mem then array['Profite bien de tes signaux aujourd''hui 🔥',
    'On est là si tu as besoin de quoi que ce soit 😊',
    'Les nouveaux pronostics t''attendent dans Paris ⚽',
    'Bonne chance pour tes matchs du jour 💪',
    'Merci d''être avec nous 🙌 Tu fais partie de la famille OVOFA.',
    'Pense à jeter un œil au Casino et à la Loterie aussi 🎰🎟️',
    'Joue tranquille et profite 👍','Tu peux prolonger ton abonnement quand tu veux depuis ton profil, sans rien perdre 😉','Content de t''avoir avec nous 😊 Belle journée !','Tu fais les bons choix 💪 Continue comme ça.','On pense à toi chaque matin en préparant les signaux ☀️',
    'On prépare chaque jour le meilleur pour nos membres ✅']
            when en then array['I totally understand 😊 At OVOFA, we''re here to support you every day.',
    'Good question 👍 The easiest is to try: everything opens in one minute in « Pricing ».',
    'You''re in the right place 🙌 Our members get their signals every day, hassle-free.',
    'Happy to help 😊 What interests you most: football, casino or lottery?',
    'Everything here is made to keep it simple ✅ You open, you choose, you play.',
    'Many players started just like you, and today they''re with us every day 💪',
    'Our team prepares everything for you every morning ☀️ You just enjoy it.',
    'You''ll see, it''s very easy to use 😊 Everything is clear and sorted by section.',
    'With OVOFA, you''re not alone choosing your matches 🤝 We do it with you.',
    'The best time to start is today 🔥 Today''s matches are already ready.',
    'We''re serious and we work hard for our members 💪 You can be at ease.',
    'I''m here for you 😊 Feel free to ask anything else.',
    'Small tip: play calmly, 2 or 3 matches a day, that''s how you move forward 👍',
    'Everything is on ovofa.com, no app needed 📲 Add it to your home screen.',
    'Your access activates by itself right after payment ✅ No need to wait for anyone.',
    'You can pay with Mobile Money or crypto, as you prefer 👌',
    'The OVOFA community grows every day 🌍 We''d be glad to have you with us.',
    'Once a member, you get everything: Bets, Casino, Lottery and Trading 🔓',
    'We do our best so you have a great day of play 🙌',
    'Noted 👍 When you''re ready, tap « Pricing » and everything unlocks.',
    'Thanks for your trust 😊 We''re glad to have you with us soon.',
    'Nothing complicated, promise 😄 You''re in within a minute.',
    'We always answer, any time ⏰ Write to us whenever you want.']
            else array['Je comprends tout à fait 😊 Chez OVOFA, on est là pour t''accompagner chaque jour.',
    'Bonne question 👍 Le plus simple, c''est d''essayer : tout s''ouvre en une minute dans « Tarifs ».',
    'Tu es au bon endroit 🙌 Nos membres reçoivent leurs signaux chaque jour, sans se casser la tête.',
    'On te répond avec plaisir 😊 Dis-moi ce qui t''intéresse le plus : le foot, le casino ou la loterie ?',
    'Ici, tout est fait pour te simplifier la vie ✅ Tu ouvres, tu choisis, tu joues.',
    'Beaucoup de joueurs ont commencé exactement comme toi, et aujourd''hui ils sont avec nous chaque jour 💪',
    'Notre équipe prépare tout pour toi chaque matin ☀️ Il te reste juste à en profiter.',
    'Tu vas voir, c''est très facile à utiliser 😊 Tout est clair et rangé par rubrique.',
    'Avec OVOFA, tu n''es plus seul pour choisir tes matchs 🤝 On le fait avec toi.',
    'Le meilleur moment pour commencer, c''est aujourd''hui 🔥 Les matchs du jour sont déjà prêts.',
    'On est sérieux et on travaille dur pour nos membres 💪 Tu peux être tranquille.',
    'Je suis là pour toi 😊 N''hésite pas si tu as d''autres questions.',
    'Petit conseil : joue tranquille, 2 ou 3 matchs par jour, c''est comme ça qu''on avance 👍',
    'Tout se passe sur ovofa.com, pas besoin d''application 📲 Ajoute-le à ton écran d''accueil.',
    'Ton accès s''active tout seul juste après le paiement ✅ Pas besoin d''attendre quelqu''un.',
    'Tu peux payer par Mobile Money (Wave, Orange, MTN, Moov…) ou en crypto, comme tu préfères 👌',
    'La communauté OVOFA grandit chaque jour 🌍 On serait content de t''avoir avec nous.',
    'Une fois membre, tu as tout : Paris, Casino, Loterie et Trading 🔓',
    'On fait de notre mieux pour que tu passes une super journée de jeu 🙌',
    'C''est noté 👍 Quand tu es prêt, touche « Tarifs » et tout se débloque.',
    'Merci pour ta confiance 😊 On est content de te compter parmi nous bientôt.',
    'Rien de compliqué, promis 😄 En une minute tu es dedans.',
    'On répond toujours, à toute heure ⏰ Écris-nous quand tu veux.'] end;
  if mem then g := g || case when en then array['I''m here for you 😊 Feel free to ask anything else.',
    'We do our best so you have a great day of play 🙌'] else array['Je suis là pour toi 😊 N''hésite pas si tu as d''autres questions.',
    'On fait de notre mieux pour que tu passes une super journée de jeu 🙌'] end; end if;
  n := array_length(g,1); st := floor(random()*n)::int;
  v := coalesce(v, array[]::text[]);
  for i in 1..n loop v := v || g[1 + ((st + i) % n)]; end loop;

  -- jamais deux fois la même réponse à la même personne : on prend la première variante pas encore envoyée
  r := null;
  foreach x in array coalesce(v, array[]::text[]) loop
    if not exists (select 1 from messages where user_id = new.user_id and from_admin and body = x) then r := x; exit; end if;
  end loop;
  if r is null then return new; end if;
  insert into messages(user_id, from_admin, body) values (new.user_id, true, r);
  return new;
end $function$

