// AJOUT : utilisé par path.join() pour localiser les vues et les partials Handlebars.
const path = require("node:path");
const { eq, inArray } = require("drizzle-orm");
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
    const { title, release, studio, tags } = req.body ?? {}; //Cette ligne récupère quatre champs du formulaire et crée une variable pour chacun et utilise un objet vide si req.body et null

    const gameTitle = typeof title === "string" ? title.trim() : "";
    const releaseDate = new Date(release);
    const studioId = Number(studio);
    const tagIds = [...new Set([tags ?? []].flat().map(Number))]; 

    // Vérifions si c'est une date valide
    const validRelease = typeof release === "string" && /^\d{4}-\d{2}-\d{2}$/.test(release) &&
                                            !Number.isNaN(releaseDate.getTime()) &&
                                            releaseDate.toISOString().slice(0, 10) === release;

    const validId = (id) => Number.isSafeInteger(id) && id > 0;

    // On vérifie si les données sont présentes
    if (!gameTitle || !validRelease || !validId(studioId) || !tagIds.every(validId)) 
    {
        return res.status(400).send("Please check the title, release date, studio, and genres.");
    }

    try 
    {
        const gameId = await db.transaction(async (tx) => {
            const [selectedStudio] = await tx.select({ id: StudioTable.studio_id })
                                              .from(StudioTable)
                                              .where(eq(StudioTable.studio_id, studioId));

            if (!selectedStudio) 
            {
                return null;
            }

            if (tagIds.length > 0) 
            {
                const selectedTags = await tx.select({ id: TagTable.tag_id })
                                             .from(TagTable)
                                             .where(inArray(TagTable.tag_id, tagIds));

                if (selectedTags.length !== tagIds.length) 
                {
                    return null;
                }
            }

            const [game] = await tx.insert(GameTable)
                                    .values({title: gameTitle, release: releaseDate, studio: studioId})
                                    .returning({ id: GameTable.games_id });

            if (tagIds.length > 0) 
            {
                await tx.insert(GameTagTable).values(tagIds.map((tagId) => ({ game_id: game.id, tag_id: tagId })));
            }

            return game.id;
        });

        if (gameId === null) 
        {
            return res.status(400).send("The selected studio or one of the selected genres could not be found.");
        }

        return res.redirect(303, `/games/${gameId}`);
    } 
    catch (error) 
    {
        console.error(error);
        return res.status(500).send("IUnable to save the game.");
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
// Création d'un jeu
app.get("/games/new", async (req, res) =>
{
    try
    {
        const studios = await db.select().from(StudioTable);
        const tags = await db.select().from(TagTable);
        res.render("game/new", {studios, tags});
    }
    catch(error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to display the form"})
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
                                            publisher: {id: PublisherTable.publisher_id, name: PublisherTable.name},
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
                                            publisher: {id: PublisherTable.publisher_id, name: PublisherTable.name}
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
        res.status(500).json({ error: "Failed to studio studios" });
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
            return res.status(404).json({ error: "Studio not found" });
        }
    }
    catch (error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to retrieve studio details" });
    }
});

app.get("/publisher/:id", async (req, res) => 
{
    const publisherId = req.params.id;
    try 
    {
        const [publisher] = await db.select({
                                            name: PublisherTable.name,
                                            description: PublisherTable.description,
                                            country: PublisherTable.country,
                                        })
                                .from(PublisherTable)
                                .where(eq(PublisherTable.publisher_id, Number(publisherId)));
        if (publisher) 
        {
            const games = await db.select({ games_id: GameTable.games_id, title: GameTable.title })
                                    .from(GameTable)
                                    .where(eq(GameTable.publisher, Number(publisherId)));
            // Pour avoir le bonne affichage des dates
            res.render("publisher/publisherDetails", { publisher, games });
        }
        else
        {
            return res.status(404).json({ error: "Publisher not found" });
        }
    }
    catch (error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to retrieve publisher details" });
    }
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
// TEST COMMIT