CREATE OR REPLACE FUNCTION public.auto_reply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b text := lower(coalesce(new.body,''));
  r text; k text; en boolean; pl text; p json; e numeric; l numeric; ef int; lf int; nm text;
  v text[]; x text; pu timestamptz; mem boolean; yw int; yn int; ys int; pct int;
begin
  if new.from_admin then return new; end if;
  select lang, pseudo into pl, nm from profiles where id = new.user_id;
  en := case
    when b ~ '\m(hello|hi|hey|how|what|why|when|where|can|does|is it|are you|please|thanks|thank|price|pay|paid|payment|subscribe|subscription|reliable|real|proof|win|lose|today|tomorrow|account|login|download|app)\M'
         and b !~ '\m(le|la|les|est|vous|je|tu|pour|comment|pourquoi|quoi|bonjour|salut)\M' then true
    when b ~ '\m(le|la|les|est|vous|je|tu|pour|comment|pourquoi|quoi|bonjour|salut|bonsoir|merci)\M' then false
    else coalesce(pl,'fr') <> 'fr' end;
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
    when b ~ '^\W*(salut|bonjour|bonsoir|cc|coucou|slt|bjr|hello|hi|hey|yo|good (morning|evening))\W*$' then 'hello'
    else null end;

  -- question inconnue : pas de réponse automatique, l'admin répond lui-même
  if k is null then return new; end if;

  select premium_until into pu from profiles where id = new.user_id;
  mem := pu is not null and pu > now();
  select count(*) filter (where result = 'w'), count(*) filter (where result is not null), count(*) filter (where score_hit)
    into yw, yn, ys from foot_matches where day = current_date - 1;
  if coalesce(yn,0) < 5 then
    select count(*) filter (where result = 'w'), count(*) filter (where result is not null), count(*) filter (where score_hit)
      into yw, yn, ys from foot_matches where day >= current_date - 7;
  end if;
  pct := case when yn > 0 then round(100.0 * yw / yn) else 0 end;

  if mem and k in ('price','pay') then k := 'member'; end if;

  if en then v := case k
    when 'hello' then array['Hello' || coalesce(' ' || nm, '') || ' 👋 Welcome to OVOFA! Ask me anything about the subscription, football predictions, casino signals or the lottery.',
                            'Hi' || coalesce(' ' || nm, '') || ' 😊 Happy to see you on OVOFA. What would you like to know?']
    when 'what' then array['OVOFA gives you every day: football predictions with odds and exact scores, casino signals (Aviator, crash games…), lottery numbers for 20+ countries and trading signals (crypto, forex, gold). 🔥',
                           'Every day on OVOFA: the best football picks, exact scores, casino signals, lottery numbers and trading signals, all in one place. 💪']
    when 'trust' then array['Yes, OVOFA is serious 💪 Recently: ' || yw || ' winning predictions out of ' || yn || ' (' || pct || ' %) and ' || ys || ' exact scores confirmed. Every result is published day by day in the Results section, so you can check for yourself. ✅',
                            'Our results speak for themselves: ' || pct || ' % of predictions won recently, with ' || ys || ' exact scores hit. Everything is public in the Results section. Join the members and see it live 🔥']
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
    when 'foot' then array['The predictions of the day are in the Bets section: our advice, the odds and the exact score for each match. ⚽',
                           'Today''s matches are ready in Bets, with odds and exact scores. Yesterday: ' || yw || ' winning predictions. 🔥']
    when 'loto' then array['The numbers of the day update automatically in the Lottery section, for 20+ countries. 🎟️']
    when 'trading' then array['Trading signals (crypto, forex, gold) update live in the Trading section. 📈']
    end;
  else v := case k
    when 'hello' then array['Bonjour' || coalesce(' ' || nm, '') || ' 👋 Bienvenue sur OVOFA ! Pose-moi ta question sur l''abonnement, les pronostics foot, les signaux casino ou la loterie.',
                            'Salut' || coalesce(' ' || nm, '') || ' 😊 Content de te voir sur OVOFA. Qu''est-ce que tu veux savoir ?']
    when 'what' then array['OVOFA te donne chaque jour : des pronostics foot avec cotes et scores exacts, des signaux casino (Aviator, crash…), les numéros de loterie de plus de 20 pays et des signaux de trading (crypto, forex, or). 🔥',
                           'Chaque jour sur OVOFA : les meilleurs pronostics foot, les scores exacts, les signaux casino, la loterie et le trading, tout au même endroit. 💪']
    when 'trust' then array['Oui, OVOFA est sérieux 💪 Ces derniers jours : ' || yw || ' pronostics gagnants sur ' || yn || ' (' || pct || ' %) et ' || ys || ' scores exacts validés. Tous nos résultats sont publiés jour après jour dans la rubrique Résultats : tu peux vérifier toi-même. ✅',
                            'Nos résultats parlent pour nous : ' || pct || ' % de pronostics gagnants ces derniers jours, avec ' || ys || ' scores exacts trouvés. Tout est public dans Résultats. Rejoins les membres et vois-le en direct 🔥']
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
    when 'foot' then array['Les pronostics du jour sont dans la rubrique Paris : notre conseil, la cote et le score exact pour chaque match. ⚽',
                           'Les matchs du jour sont prêts dans Paris, avec cotes et scores exacts. Hier : ' || yw || ' pronostics gagnants. 🔥']
    when 'loto' then array['Les numéros du jour se mettent à jour automatiquement dans la rubrique Loterie, pour plus de 20 pays. 🎟️']
    when 'trading' then array['Les signaux de trading (crypto, forex, or) se mettent à jour en direct dans la rubrique Trading. 📈']
    end;
  end if;

  -- jamais deux fois la même réponse à la même personne : on prend la première variante pas encore envoyée
  r := null;
  foreach x in array coalesce(v, array[]::text[]) loop
    if not exists (select 1 from messages where user_id = new.user_id and from_admin and body = x) then r := x; exit; end if;
  end loop;
  if r is null then return new; end if;
  insert into messages(user_id, from_admin, body) values (new.user_id, true, r);
  return new;
end $function$

