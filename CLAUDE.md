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
