// AJOUT : utilisé par path.join() pour localiser les vues et les partials Handlebars.
const path = require("node:path");
const { eq } = require("drizzle-orm");
// ----
const express = require("express");
const bodyParser = require("body-parser");
const db = require("./db");
const { GameTable, StudioTable, PublisherTable, TagTable, GameTagTable, FavoriteGame} = require("./db/schema"); // AJOUT : importation des tables de la base de données

const app = express();
const PORT = 3000;

const hbs = require("hbs");

// Configuration de Handlebars pour Express
app.set("view engine", "hbs"); // On définit le moteur de template que Express va utiliser
app.set("views", path.join(__dirname, "views")); // On définit le dossier des vues (dans lequel se trouvent les fichiers .hbs)
hbs.registerPartials(path.join(__dirname, "views", "partials")); // On définit le dossier des partials (composants e.g. header, footer, menu...)

// On définit un middleware pour parser les données des requêtes entrantes.
// Cela permet de récupérer les données envoyées via des formulaires et les rendre disponibles dans req.body.
app.use(bodyParser.urlencoded({ extended: true }));

app.get("/", async (req, res) => {
    const Favoritegames = await db.select({favorites_id: FavoriteGame.favorites_id,
                                            games_id: GameTable.games_id,
                                             title: GameTable.title})
                                .from(FavoriteGame)
                                .leftJoin(GameTable, eq(FavoriteGame.games_id, GameTable.games_id));    // RENAME : tasks --> games
    res.render("home", { Favoritegames });
});

app.post("/game", async (req, res) => {
    const { title } = req.body;
    try {
        await db.insert(StudioTable).values({ title }); // Ici on ne stock pas le retour de la requête, mais on attend quand même son exécution
        res.status(201).redirect("/games"); // On redirige vers la page des jeux
    } catch (error) {
        console.error(error);
        res.status(400).json({ error: "Game creation failed" });
    }
});
// AJOUT : route pour afficher la liste des jeux
app.get("/games", async (req, res) =>
{
    try
    {
        const games = await db.select().from(GameTable);
        const Favoritegames = await db.select({favorites_id: FavoriteGame.favorites_id, games_id: GameTable.games_id, title: GameTable.title}).from(FavoriteGame).leftJoin(GameTable, eq(FavoriteGame.games_id, GameTable.games_id));
        if (!games || games.length === 0)
        {
            return res.status(404).json({ error: "No games found" });
        }
        res.render("game/list", { games, Favoritegames });
    }
    catch (error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to retrieve games" });
    }
});
// AJOUT : route pour afficher les détails d'un jeu spécifique
app.get("/games/:id", async (req, res) => 
{
    const gameId = req.params.id;
    try 
    {
        const [game] = await db.select({
                                            title: GameTable.title,
                                            release: GameTable.release,
                                            studio: {id: StudioTable.studio_id, name: StudioTable.name},
                                            publisher: PublisherTable.name,
                                        })
                                .from(GameTable)
                                .leftJoin(StudioTable, eq(GameTable.studio, StudioTable.studio_id))
                                .leftJoin(PublisherTable, eq(GameTable.publisher, PublisherTable.publisher_id))
                                .where(eq(GameTable.games_id, Number(gameId)));
        if (game) 
        {
            const tags = await db.select({ name: TagTable.name })
                                    .from(GameTagTable)
                                    .innerJoin(TagTable, eq(GameTagTable.tag_id, TagTable.tag_id))
                                    .where(eq(GameTagTable.game_id, Number(gameId)));
            // Pour avoir le bonne affichage des dates
            game.release = game.release.toLocaleDateString("fr-FR", { timeZone: "UTC"});
            res.render("game/gameDetails", { game, tags });
        }
        else
        {
            return res.status(404).json({ error: "Game not found" });
        }
    }
    catch (error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to retrieve game details" });
    }
});
// AJOUT : route pour ajouter/enlever un jeu de nos favoris
app.post("/games/:id", async (req, res) => 
{
    const gameId = req.params.id;
    const [isfavorite] = await db.select().from(FavoriteGame).where(eq(FavoriteGame.games_id, Number(gameId)));
    if (isfavorite)
    {
        await db.delete(FavoriteGame).where(eq(FavoriteGame.games_id, Number(gameId)));
    }
    else
    {

        await db.insert(FavoriteGame).values({ games_id: gameId});
    }
    try 
    {
        const [game] = await db.select({
                                            title: GameTable.title,
                                            release: GameTable.release,
                                            studio: {id: StudioTable.studio_id, name: StudioTable.name},
                                            publisher: PublisherTable.name,
                                        })
                                .from(GameTable)
                                .leftJoin(StudioTable, eq(GameTable.studio, StudioTable.studio_id))
                                .leftJoin(PublisherTable, eq(GameTable.publisher, PublisherTable.publisher_id))
                                .where(eq(GameTable.games_id, Number(gameId)));
        if (game) 
        {
            const tags = await db.select({ name: TagTable.name })
                                    .from(GameTagTable)
                                    .innerJoin(TagTable, eq(GameTagTable.tag_id, TagTable.tag_id))
                                    .where(eq(GameTagTable.game_id, Number(gameId)));
            // Pour avoir le bonne affichage des dates
            game.release = game.release.toLocaleDateString("fr-FR", { timeZone: "UTC"});
            res.render("game/gameDetails", { game, tags });
        }
        else
        {
            return res.status(404).json({ error: "Game not found" });
        }
    }
    catch (error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to retrieve game details" });
    }
});
// AJOUT : route pour afficher la liste des studios
app.get("/studios", async (req, res) =>
{
    try
    {
        const studios = await db.select().from(StudioTable); 
        if (!studios || studios.length === 0)
        {
            return res.status(404).json({ error: "No studio found" });
        }
        res.render("studio/list", { studios });
    }
    catch (error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to retrieve studios" });
    }
});
// AJOUT : route pour afficher les détails d'un studio
app.get("/studios/:id", async (req, res) => 
{
    const studioId = req.params.id;
    try 
    {
        const [studio] = await db.select({
                                            name: StudioTable.name,
                                            description: StudioTable.description,
                                            country: StudioTable.country,
                                        })
                                .from(StudioTable)
                                .where(eq(StudioTable.studio_id, Number(studioId)));
        if (studio) 
        {
            const games = await db.select({ games_id: GameTable.games_id, title: GameTable.title })
                                    .from(GameTable)
                                    .where(eq(GameTable.studio, Number(studioId)));
            // Pour avoir le bonne affichage des dates
            res.render("studio/studioDetails", { studio, games });
        }
        else
        {
            return res.status(404).json({ error: "Game not found" });
        }
    }
    catch (error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to retrieve game details" });
    }
});
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});