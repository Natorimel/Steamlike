// AJOUT : utilisé par path.join() pour localiser les vues et les partials Handlebars.
const path = require("node:path");
const { eq } = require("drizzle-orm");

// App

const express = require("express");
const bodyParser = require("body-parser");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const db = require("./db");
const { GameTable, StudioTable, PublisherTable, TagTable, GameTagTable, UserTable } = require("./db/schema"); // AJOUT : importation des tables de la base de données

const app = express();
app.use(express.static(path.join(__dirname, "views")));

const PORT = 3000;

const hbs = require("hbs");

// Configuration de Handlebars pour Express
app.set("view engine", "hbs"); // On définit le moteur de template que Express va utiliser
app.set("views", path.join(__dirname, "views")); // On définit le dossier des vues (dans lequel se trouvent les fichiers .hbs)
hbs.registerPartials(path.join(__dirname, "views", "partials")); // On définit le dossier des partials (composants e.g. header, footer, menu...)

// On définit un middleware pour parser les données des requêtes entrantes.
// Cela permet de récupérer les données envoyées via des formulaires et les rendre disponibles dans req.body.
app.use(bodyParser.urlencoded({ extended: true }));

app.use(session({
    secret: process.env.SESSION_SECRET || "change-moi-en-dev",
    resave: false,
    saveUninitialized: false,
}));

app.use((req, res, next) => {
    res.locals.user = req.session.user;
    next();
});


// Routes
app.get("/", async (req, res) => {
    const games = await db.select().from(GameTable);    // RENAME : tasks --> games
    res.render("home", { games });;
});

app.get("/account", (req, res) => {
    res.render("account");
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
        if (!games || games.length === 0)
        {
            return res.render("game/list", { games: [] }) // pour ne pas avoir une erreur 404 bloquante
        }
        res.render("game/list", { games });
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
                                            studio: StudioTable.name,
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
           return res.render("game/list", { games: [] }); // Pour ne pas avoir une erreur si il n'y a pas de jeu
        }
    }
    catch (error)
    {
        console.error(error);
        res.status(500).json({ error: "Failed to retrieve game details" });
    }
});

// Profils (inscription // connexion)

app.post("/inscrire", async (req, res) => {
    const { username, email, password, studio_name, studio_description } = req.body;
    try {
        const hash = await bcrypt.hash(password, 10);

        let studioId = null;
        if (studio_name && studio_name.trim() !== "") {
            const [studio] = await db.insert(StudioTable)
                .values({ name: studio_name.trim(), description: studio_description || "" })
                .returning({ id: StudioTable.studio_id });
            studioId = studio.id;
        }

        const [user] = await db.insert(UserTable).values({ username, email, password: hash, studio: studioId }).returning({ id: UserTable.user_id, username: UserTable.username, studio: UserTable.studio }); // Plus long tu meurre Sorry pas Sorry 

        req.session.user = user; // contient maintenant { id, username, studio }
        res.redirect("/profils");
    } catch (error) {
        console.error(error);
        res.status(400).render("account", { error: "Inscription impossible (email déjà utilisé ?)" });
    }
});

app.post("/connexion", async (req, res) => {
    const { email, password } = req.body;
    try {
        const [user] = await db.select().from(UserTable).where(eq(UserTable.email, email));
        const ok = user && await bcrypt.compare(password, user.password);

        if (!ok) {
            return res.status(401).render("account", { error: "Email ou mot de passe incorrect" });
        }

        req.session.user = {
            id: user.user_id,
            username: user.username,
            studio: user.studio,   // null si ce n'est pas un studio
        };
        res.redirect("/profils");
    } catch (error) {
        console.error(error);
        res.status(500).render("account", { error: "Erreur serveur" });
    }
});

app.post("/deconnexion", (req, res) => {
    req.session.destroy(() => res.redirect("/"));
});

function requireLogin(req, res, next) {
    if (!req.session.user) return res.redirect("/account");
    next();
}

app.get("/profils", requireLogin, async (req, res) => {
    try {
        const [profile] = await db.select({
                username: UserTable.username,
                email: UserTable.email,
                studioId: StudioTable.studio_id,
                studioName: StudioTable.name,
                studioDescription: StudioTable.description,
                studioCountry: StudioTable.country,
            }).from(UserTable).leftJoin(StudioTable, eq(UserTable.studio, StudioTable.studio_id)).where(eq(UserTable.user_id, req.session.user.id));

        if (!profile) {
            return req.session.destroy(() => res.redirect("/account"));
        }

        let games = [];
        if (profile.studioId) {
            games = await db.select().from(GameTable)
                            .where(eq(GameTable.studio, profile.studioId));
        }

        res.render("profils", { profile, games });
    } catch (error) {
        console.error(error);
        res.status(500).send("Impossible de charger le profil");
    }
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});