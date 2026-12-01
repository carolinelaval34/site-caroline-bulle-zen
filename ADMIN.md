# Espace admin (carolinelaval.com/admin)

## Fonctionnement

| Élément | Emplacement |
|---|---|
| Interface | `public/admin/` |
| API (Cloudflare Pages Functions) | `functions/api/`, `server/` |
| Photos de l'accueil | `src/data/parametres.json` |
| Événements | `src/data/actualites/*.json` |
| Images | `src/assets/medias/` |
| Modèles HTML | `src/templates/` (anciennement dans `public/`) |

Chaque enregistrement crée un commit sur la branche `cloudflare`, ce qui reconstruit le site.
Avant de modifier le code, faire `git pull` : elle ajoute désormais des commits.

## Mise en ligne (une seule fois)

Toutes les commandes se lancent depuis le dossier du projet.

### 1. Cloudflare

Fait le 1er décembre 2026 : stockage `ADMIN_KV` créé et déclaré dans `wrangler.toml`,
secret `AUTH_SECRET` enregistré. En cas de besoin : `npx wrangler@4 login`.

### 2. Jeton GitHub

Depuis le compte `carolinelaval34` : Settings, Developer settings, Fine-grained tokens.
Dépôt : uniquement `site-caroline-bulle-zen`. Permission : Contents en lecture et écriture.
Noter la date d'expiration : à cette date, il faudra créer un nouveau jeton.

### 3. Clé Klaviyo

Settings, API keys, Create Private API Key, avec accès complet à Events et Profiles.

### 4. Secrets

Chaque commande demande la valeur : ne l'écrire dans aucun fichier.

```
npx wrangler@4 pages secret put GITHUB_TOKEN --project-name site-caroline-bulle-zen
npx wrangler@4 pages secret put KLAVIYO_API_KEY --project-name site-caroline-bulle-zen
```

`AUTH_SECRET` : une longue chaîne aléatoire. La changer oblige à recréer les mots de passe.

### 5. Publier

Commit puis push sur `cloudflare`.

### 6. E-mail Klaviyo

1. Sur `/admin`, demander un premier lien (aucun e-mail ne part, mais la métrique apparaît dans Klaviyo).
2. Créer un Flow déclenché par la métrique **Admin - Lien de connexion**, avec un seul e-mail.
3. Bouton « Créer mon mot de passe » avec pour adresse `{{ event.lien }}`.
4. Désactiver **Smart Sending** (sinon un second lien peut ne pas partir) et le suivi des clics.
5. Demander le statut **transactionnel** pour que l'e-mail parte même en cas de désabonnement.
6. Passer le Flow en **Live**, puis redemander un lien.

## Adresses autorisées

`ADMIN_EMAILS` dans `wrangler.toml`. Chaque adresse a son propre mot de passe.
Retirer une adresse puis publier coupe son accès.
