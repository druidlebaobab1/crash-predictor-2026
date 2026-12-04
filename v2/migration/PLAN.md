# Passage de crashpredictor.fr vers le nouveau domaine

Membres : stockés dans **Supabase** (même projet réutilisé, aucun nouvel abonnement).
L'état des cycles de signaux est dans `data/members.json` sur le serveur (à copier).

## 1. Avant
- [ ] Valider la nouvelle version (`v2/`).
- [ ] Acheter le domaine (Cloudflare OK pour le domaine).
- [ ] Hébergement PHP : ajouter le nouveau domaine sur Hostinger (pas de nouvel hébergeur nécessaire).
- [ ] Dans Supabase > Authentication > URL Configuration : ajouter `https://NOUVEAU-DOMAINE.com` aux URL autorisées.
- [ ] MaketoU : mettre à jour les URL de retour et de webhook vers le nouveau domaine.
- [ ] Nettoyer la liste email (service de vérification) avant l'annonce.
- [ ] Afficher pendant 7 jours sur l'ancien site : « Nous déménageons vers NOUVEAU-DOMAINE.com ».

## 2. Jour J
- [ ] Mettre le nouveau site en ligne sur le nouveau domaine (HTTPS actif).
- [ ] Copier `data/members.json` de l'ancien site vers le nouveau.
- [ ] Sur crashpredictor.fr : installer `old-domain.htaccess` (redirection 301), domaine remplacé.
- [ ] Google Search Console : ajouter le nouveau domaine, puis outil « Changement d'adresse » depuis l'ancien.
- [ ] Envoyer l'email d'annonce aux adresses vérifiées.

## 3. Après
- [ ] Garder crashpredictor.fr renouvelé au moins 1 an (redirection active).
- [ ] Vérifier qu'un ancien membre se connecte avec son email et mot de passe habituels.
- [ ] Vérifier un paiement test MaketoU.
