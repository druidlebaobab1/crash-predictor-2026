-- Réponse automatique du support (instantanée, sans serveur), en français ou en anglais.
-- Langue : profil du membre (lang) sinon mots du message. Réponses honnêtes : jamais de gain promis.
create or replace function public.auto_reply() returns trigger language plpgsql security definer set search_path=public as $$
declare
  b text := lower(coalesce(new.body,''));
  r text; k text; en boolean; pl text; p json; e int; l int; ef int; lf int; nm text;
begin
  if new.from_admin then return new; end if;
  select lang, pseudo into pl, nm from profiles where id = new.user_id;
  en := case
    when b ~ '\m(hello|hi|hey|how|what|why|when|where|can|does|is it|are you|please|thanks|thank|price|pay|paid|payment|subscribe|subscription|reliable|real|proof|win|lose|today|tomorrow|account|login|download|app)\M'
         and b !~ '\m(le|la|les|est|vous|je|tu|pour|comment|pourquoi|quoi|bonjour|salut)\M' then true
    when b ~ '\m(le|la|les|est|vous|je|tu|pour|comment|pourquoi|quoi|bonjour|salut|bonsoir|merci)\M' then false
    else coalesce(pl,'fr') <> 'fr' end;
  p := price_now(); e := coalesce((p->>'e')::int,8); l := coalesce((p->>'l')::int,15);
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

  if k is null then
    -- question inconnue : un seul message d'attente toutes les 10 minutes
    if exists (select 1 from messages where user_id = new.user_id and from_admin and created_at > now() - interval '10 minutes') then return new; end if;
    k := 'wait';
  end if;

  if en then r := case k
    when 'hello' then 'Hello' || coalesce(' ' || nm, '') || ' 👋 Welcome to OVOFA. How can I help you? You can ask about the subscription, the football predictions, the casino signals or the lottery.'
    when 'what' then 'OVOFA gives you every day: football predictions with odds and exact scores, signals for casino games (Aviator, crash games…), lottery numbers and trading signals (crypto, forex, gold). All past results, won and lost, are in the Results section.'
    when 'trust' then 'Honest answer: no prediction is 100 % sure, nobody can guarantee a win, and you can lose. What we do: we publish every result, won and lost, in the Results section, so you can check our record before subscribing. Only bet what you can afford to lose.'
    when 'price' then 'Essential: ' || e || ' $ per month. Elite: ' || l || ' $ per month (football + basketball, hockey, handball, volleyball, rugby, win alerts, priority support). 3 months = −10 %, 12 months = −25 %. Tap « Pricing » to choose.'
    when 'pay' then 'To subscribe: tap « Pricing », choose your plan and duration, then Mobile Money or crypto. Pay on the secure page; you come back to OVOFA and your access opens by itself within a few minutes.'
    when 'paid' then 'If you paid through the OVOFA payment page, your access opens by itself within a few minutes: close the site and open it again. Still locked after 10 minutes? Send here the payment reference or a screenshot, and an advisor activates it for you.'
    when 'login' then 'Your sign-up code is sent by e-mail within a minute; also check your spam folder. It is valid for 10 minutes. Once logged in, you stay logged in on your phone.'
    when 'app' then 'No download needed: open ovofa.com in your browser, then add it to your home screen. It then opens like an app.'
    when 'fifa' then 'We do not cover virtual football (FIFA, e-football). OVOFA covers real matches only.'
    when 'casino' then 'Open a game, then tap « Get my position ». Bet the advised amount, cash out at the target, then take a break. Signals are a help, not a guarantee.'
    when 'foot' then 'The predictions of the day are in the Bets section: our advice, the odds and the exact score for each match, with yesterday''s results.'
    when 'loto' then 'The numbers of the day update automatically every day in the Lottery section, country by country.'
    when 'trading' then 'Trading signals (crypto, forex, gold) update live in the Trading section.'
    else 'Thanks for your message' || coalesce(', ' || nm, '') || '. An OVOFA advisor will answer you here very soon.' end;
  else r := case k
    when 'hello' then 'Bonjour' || coalesce(' ' || nm, '') || ' 👋 Bienvenue sur OVOFA. Comment puis-je t''aider ? Tu peux me poser une question sur l''abonnement, les pronostics foot, les signaux casino ou la loterie.'
    when 'what' then 'OVOFA te donne chaque jour : des pronostics foot avec cotes et scores exacts, des signaux pour les jeux casino (Aviator, crash…), les numéros de loterie et des signaux de trading (crypto, forex, or). Tous les résultats passés, gagnés comme perdus, sont dans la rubrique Résultats.'
    when 'trust' then 'Réponse honnête : aucun pronostic n''est sûr à 100 %, personne ne peut garantir un gain, et on peut perdre. Ce que nous faisons : nous publions tous nos résultats, gagnés et perdus, dans la rubrique Résultats, pour que tu vérifies avant de t''abonner. Ne mise que ce que tu peux te permettre de perdre.'
    when 'price' then 'Essentiel : ' || e || ' $ par mois (≈ ' || ef || ' FCFA). Élite : ' || l || ' $ par mois (≈ ' || lf || ' FCFA), avec foot et basket, hockey, handball, volley, rugby, alertes de gains et support prioritaire. 3 mois = −10 %, 12 mois = −25 %. Touche « Tarifs » pour choisir.'
    when 'pay' then 'Pour t''abonner : touche « Tarifs », choisis ta formule et ta durée, puis Mobile Money (Wave, Orange, MTN, Moov…) ou crypto. Tu paies sur la page sécurisée, tu reviens sur OVOFA et ton accès s''ouvre tout seul en quelques minutes.'
    when 'paid' then 'Si tu as payé sur la page de paiement OVOFA, ton accès s''ouvre tout seul en quelques minutes : ferme le site puis rouvre-le. Toujours bloqué après 10 minutes ? Envoie ici la référence du paiement ou une capture, et un conseiller l''active pour toi.'
    when 'login' then 'Le code d''inscription arrive par e-mail en moins d''une minute ; regarde aussi dans les spams. Il est valable 10 minutes. Une fois connecté, tu restes connecté sur ton téléphone.'
    when 'app' then 'Pas besoin de télécharger : ouvre ovofa.com dans ton navigateur, puis ajoute-le à ton écran d''accueil. Il s''ouvre ensuite comme une application.'
    when 'fifa' then 'Nous ne couvrons pas le foot virtuel (FIFA, e-football). OVOFA couvre uniquement les vrais matchs.'
    when 'casino' then 'Ouvre un jeu puis touche « Obtenir ma position ». Mise le montant conseillé, encaisse à l''objectif, puis fais une pause. Les signaux sont une aide, pas une garantie.'
    when 'foot' then 'Les pronostics du jour sont dans la rubrique Paris : notre conseil, la cote et le score exact pour chaque match, avec les résultats de la veille.'
    when 'loto' then 'Les numéros du jour se mettent à jour automatiquement chaque jour dans la rubrique Loterie, pays par pays.'
    when 'trading' then 'Les signaux de trading (crypto, forex, or) se mettent à jour en direct dans la rubrique Trading.'
    else 'Merci pour ton message' || coalesce(', ' || nm, '') || '. Un conseiller OVOFA te répond ici très vite.' end;
  end if;
  -- pas deux fois la même réponse en 3 minutes
  if exists (select 1 from messages where user_id = new.user_id and from_admin and body = r and created_at > now() - interval '3 minutes') then return new; end if;
  insert into messages(user_id, from_admin, body) values (new.user_id, true, r);
  return new;
end $$;
drop trigger if exists support_auto_reply on public.messages;
create trigger support_auto_reply after insert on public.messages for each row execute function public.auto_reply();
