# OVOFA — règles permanentes

Le site en ligne est `v2/` (index.html + admin.html), déployé par Cloudflare depuis `main`.

## Verrou anti-zoom (règle à vie, ne jamais retirer)
Le propriétaire exige que le site ne s'agrandisse jamais, sur iPhone comme sur Android
(pincement, double toucher, toucher un champ). Dans `v2/index.html` ET `v2/admin.html` :
- meta viewport avec `maximum-scale=1` et `user-scalable=no` ;
- CSS `touch-action:pan-x pan-y` sur `html,body,*` ;
- script dans le `<head>` qui bloque `gesturestart/gesturechange/gestureend`, `dblclick`,
  le `touchmove` à deux doigts et le double `touchend` rapide ;
- tous les champs (`input`, `select`, `textarea`) en `font-size` 16 px minimum.
Toute nouvelle page doit les recevoir aussi. Le contrôle `.github/workflows/zoom-lock.yml` échoue si l'un manque.

## Connexion à vie (règle à vie, ne jamais retirer)
Un membre reste connecté tant qu'il ne se déconnecte pas lui-même. Le jeton de rafraîchissement
est aussi gardé dans un cookie serveur HttpOnly de 400 jours (`worker/index.js`, routes `/k/save`,
`/k/get`, `/k/clear`) ; `loadMe` restaure la session depuis ce cookie si le navigateur a vidé son stockage.
Côté Supabase : `sessions_timebox` et `sessions_inactivity_timeout` doivent rester à 0.

## Textes qui s'adaptent (règle à vie)
Aucun texte ne doit déborder, quelle que soit la langue ou la taille du téléphone (petits iPhone, Android).
`v2/i18n.js` réduit tout seul la taille d'un texte trop long pour son bouton ou sa tuile (fonction `fit`),
puis le passe sur 2 lignes si besoin. Tout nouveau texte doit être vérifié dans les 10 langues à 360 px et 375 px.

## 10 langues
Français par défaut ; la langue du téléphone est détectée (fr, en, es, pt, de, it, ru, tr, zh, hi, sinon anglais).
Drapeau dans l'en-tête à côté de la cloche. Traductions dans `v2/i18n/<code>.json` (clé = texte français exact) :
tout nouveau texte français du site doit y être ajouté. Les noms de jeux, de marques (1win, 1xBet, Betclic) et de ligues ne se traduisent pas.

## E-mails des clients (règle à vie, ne jamais retirer)
Aucun agrégateur de paiement (Maketou, SasPay, ou tout autre) ne reçoit jamais la vraie adresse e-mail
d'un client : seul Supabase la garde. `supabase/functions/mkt/index.ts` envoie à la place
`client.<n° de commande>@ovofa.com` (fonction `privEmail`), jamais une adresse modifiée qui pourrait appartenir
à un inconnu. Ni numéro de téléphone. Le nom envoyé est le pseudo du membre (sinon « Client »).
