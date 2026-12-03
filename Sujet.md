# Steamlike

## Présentation

Bibliothèque de jeux vidéo : on peut parcourir le catalogue, consulter la fiche d'un jeu (date de sortie, genres, studio, éditeur), consulter les pages des studios et des éditeurs, créer un compte, et, pour un compte éditeur, gérer ses propres jeux. Une interface d'administration permet de gérer les utilisateurs, les éditeurs et les studios.

## Membres

- LAMBONI NALEDI Mathis
- NICOLAS ROBERT Soélie
- CHAMBRE LAVERGNE Quentin

## Stack technique

| Rôle | Technologie |
|---|---|
| Serveur | Node.js 22, Express |
| Templates | Handlebars (`hbs`), rendu côté serveur |
| Base de données | SQLite (fichier `data/steamlike.db`) via libsql |
| ORM / migrations | Drizzle ORM, Drizzle Kit |
| Authentification | `express-session` (sessions), `bcryptjs` (hash des mots de passe) |
| Style | CSS (thème sombre), sans framework |
| Conteneurisation | Docker et Docker Compose 

## Prérequis

- Node.js 22 et npm
- Docker et le plugin Docker Compose (facultatif avec l'option `--no-docker`)
- `sudo` disponible (uniquement si le dossier `data/` doit être remis à ton utilisateur après un passage du conteneur)

## Lancement

Depuis un clone vierge du dépôt :

```bash
git clone <url-du-depot>
cd <dossier>
chmod +x init.sh
./init.sh
```

Le script `init.sh` :

1. vérifie les prérequis ;
2. crée le fichier `.env` s'il n'existe pas (`PORT=3000`, `DATABASE_URL=file:./data/steamlike.db`) ;
3. installe les dépendances (`npm ci` ou `npm install`) ;
4. applique le schéma de la base avec Drizzle (`drizzle-kit push`) ;
5. lance le seed (`node seed.js`) ;
6. construit et démarre les conteneurs (`docker compose up -d --build`).

Sans Docker :

```bash
./init.sh --no-docker
npm start
```

URL de l'application une fois lancée : http://localhost:3000

Logs : `docker logs steamlike -f`

## Modèle de données

**Entités** (tables) : `games`, `studio`, `publisher`, `tag`, `users`, plus la table d'association `game_tag`.

**Relations 1-N**

- un studio possède plusieurs jeux (`games.studio_id` → `studio.id`) ;
- un éditeur publie plusieurs jeux (`games.publisher_id` → `publisher.id`) ;
- un éditeur peut avoir plusieurs comptes utilisateurs (`users.publisher_id` → `publisher.id`, facultatif).

**Relation N-N**

- jeux ↔ tags (genres), via la table `game_tag` (`game_id`, `tag_id`).

**Contenu du seed** (`seed.js`) : 5 studios, 5 éditeurs, 10 tags, 15 jeux et 40 relations jeu/tag.

## Routes principales

| Page | URL | Accès |
|---|---|---|
| Accueil | `/` | public |
| Liste des jeux | `/games` | public |
| Fiche d'un jeu | `/games/:id` | public |
| Studios / éditeurs | `/studios`, `/studios/:id`, `/publishers`, `/publishers/:id` | public |
| Connexion / inscription | `/account` | public |
| Profil | `/profils` | connecté |
| Ajouter un jeu | `/games/new` | éditeur |
| Mes jeux | `/games/my-games` | éditeur |
| Modifier / supprimer un jeu | `/games/:id/edit`, `/games/:id/delete` | éditeur |
| Gestion des utilisateurs | `/admin/users` | admin |
| Gestion des éditeurs | `/admin/publishers` | admin |
| Gestion des studios | `/admin/studios` | admin |
