# Steamlike

Steamlike est un catalogue de jeux vidéo. Les fiches présentent la date de sortie, le studio, l’éditeur et les genres de chaque jeu.

## Fonctionnalités

- **Visiteur** : Parcourir le catalogue et consulter les fiches des jeux, studios, éditeurs et genres.
- **Utilisateur connecté** :  Ajouter ou retirer des jeux de sa liste personnelle, accessible dans son profil.
- **Éditeur** : Créer, modifier et supprimer les jeux de son éditeur, choisir leur studio et leurs genres et créer un studio.
- **Administrateur** : Modifier les rôles, rattacher les comptes à un éditeur et gérer les genres, éditeurs et studios.

## Technologies

Node.js 22, Express, Handlebars et CSS. Les données sont stockées dans SQLite via libSQL et Drizzle ORM. Les sessions utilisent `express-session` et les mots de passe sont hachés avec `bcryptjs`.

## Installation locale

Prérequis : Node.js 22 et npm.

Sous Windows, crée un fichier `.env` à la racine avec `DATABASE_URL=file:./data/steamlike.db`, puis ouvre PowerShell dans le projet.

```powershell
New-Item -ItemType Directory -Force data
npm.cmd ci
npx.cmd drizzle-kit push
node seed.js
npm.cmd start
```

Sous Linux, le script prépare le fichier `.env`, installe les dépendances et applique le schéma.

```bash
bash init.sh --no-docker
node seed.js
npm start
```

Sur une base de démonstration vide, `node seed.js` charge le catalogue. Le script efface les données du catalogue avant de les recréer.

Avec Docker et Docker Compose installés, `bash init.sh` prépare la base et démarre le conteneur. Sur une base vide, `docker compose exec app node seed.js` charge les données.

L’application est accessible sur [localhost:3000](http://localhost:3000).

## Comptes de test

Le seed crée le compte de démonstration `admin@steamlike.test`. À la première création, il affiche un mot de passe généré dans le terminal. Utilise ces identifiants sur `/account`. Les relances conservent le compte et son mot de passe.

Pour tester le rôle éditeur, inscris un deuxième compte via `/account`, puis utilise `/admin/users` pour lui attribuer le rôle `editeur` et le rattacher à un éditeur.

## Modèle de données

Les entités principales du catalogue sont les jeux et les studios.

| Relation | Type | Stockage |
| --- | --- | --- |
| Un studio développe plusieurs jeux | 1-N | `games.studio_id` |
| Un éditeur publie plusieurs jeux | 1-N | `games.publisher_id` |
| Un jeu peut avoir plusieurs genres, et un genre regroupe plusieurs jeux | N-N | `game_tag` |
| Un utilisateur peut enregistrer plusieurs jeux, et un jeu peut figurer dans plusieurs listes | N-N | `user_game` |

Le seed fournit un compte admin de démonstration, 15 jeux, 5 studios, 5 éditeurs et 10 genres, avec des associations entre jeux et genres.

## Parcours de démonstration

| Parcours | Page |
| --- | --- |
| Catalogue et fiche d’un jeu | `/games`, `/games/:id` |
| Studios et éditeurs | `/studios`, `/publishers` |
| Genres et jeux associés | `/genders`, `/genders/:id` |
| Connexion et inscription | `/account` |
| Profil et liste personnelle | `/profils` |
| Création et gestion des jeux par un éditeur | `/games/new`, `/games/my-games` |
| Création d’un studio | `/studio/new` |
| Gestion des rôles et rattachement à un éditeur | `/admin/users` |
| Gestion des éditeurs | `/admin/publishers` |
| Gestion des genres et studios | Actions disponibles sur `/genders` et `/studios` avec un compte admin |
