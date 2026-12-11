-- Réponse automatique du support (instantanée, sans serveur)
create or replace function public.auto_reply() returns trigger language plpgsql security definer set search_path=public as $$
declare b text := lower(new.body); r text;
begin
  if new.from_admin then return new; end if;
  r := case
    when b ~ '(paie|paye|payer|paiement|usdt|crypto|orange|wave|mtn|momo|carte|abonn|prix|tarif|combien|débloq|debloq)' then
      'Pour t''abonner : touche « Débloquer », choisis ta formule puis ton moyen de paiement. Dès que le paiement est reçu, ton accès s''active tout seul. Dès 10 $ par mois.'
    when b ~ '(code|e-?mail|inscri|compte|connex|mot de passe|password)' then
      'Le code arrive par e-mail en moins d''une minute. Regarde aussi dans les spams. Il est valable 10 minutes.'
    when b ~ '(signal|position|jeu|aviator|crash|lucky|apple|chicken|mines|pr[ée]di)' then
      'Ouvre un jeu puis touche « Obtenir ma position ». Mise le montant conseillé, encaisse à l''objectif, puis fais une pause.'
    when b ~ '(match|coupon|pari|foot|sport)' then
      'Le coupon du jour est publié chaque jour dans l''onglet Paris, avec les résultats des jours précédents.'
    when b ~ '(loto|loterie|euromillion|keno|numéro|numero)' then
      'Les numéros du jour se mettent à jour automatiquement chaque jour dans l''onglet Loterie.'
    when b ~ '(trading|btc|bitcoin|forex|gold|eth)' then
      'Les signaux de trading se mettent à jour en direct, toutes les 30 secondes, dans l''onglet Trading.'
    else null end;
  if r is null then
    if exists (select 1 from messages where user_id = new.user_id and from_admin and created_at > now() - interval '10 minutes') then return new; end if;
    r := 'Bien reçu ! Un conseiller OVOFA te répond ici très vite.';
  end if;
  insert into messages(user_id, from_admin, body) values (new.user_id, true, r);
  return new;
end $$;
drop trigger if exists support_auto_reply on public.messages;
create trigger support_auto_reply after insert on public.messages for each row execute function public.auto_reply();
