// AJOUT : utilisé par path.join() pour localiser les vues et les partials Handlebars.
const path = require("node:path");
const { eq, inArray } = require("drizzle-orm");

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

async function findPublisherAccount(userId) {
    const [account] = await db.select({
        role: UserTable.role,
        publisherID: PublisherTable.publisher_id,
        publisherName: PublisherTable.name,
    })
        .from(UserTable)
        .innerJoin(PublisherTable, eq(UserTable.publisher, PublisherTable.publisher_id))
        .where(eq(UserTable.user_id, userId));

    return account;
}

// AJOUT : route pour afficher la liste des jeux
app.post("/game", requireLogin, async (req, res) =>
{ 
    const { title, release, studio, tags } = req.body ?? {}; //Cette ligne récupère quatre champs du formulaire et crée une variable pour chacun et utilise un objet vide si req.body et null
    const gameTitle = typeof title === "string" ? title.trim() : "";
    const releaseDate = new Date(release);
    const studioId = Number(studio);
    const tagIds = [...new Set([tags ?? []].flat().map(Number))]; 

    // On récupère le rôle et l'éditeur de l'utilisateur connecté
    const account = await findPublisherAccount(req.session.user.id);

    // On vérifie si l'utilisateur est bien un éditeur
    if (account?.role !== "editeur")
    {
        return res.status(403).send("Only accounts linked to a publisher can create games.");
    }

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
                                    .values({title: gameTitle, release: releaseDate, studio: studioId, publisher: account.publisherID})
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
        return res.status(500).send("Unable to save the game.");
    }
});
app.get("/games", async (req, res) => 
{
    try 
    {
        const games = await db.select().from(GameTable);
        return res.render("game/list", { games });
    } 
    catch (error) 
    {
        console.error(error);
        return res.status(500).json({ error: "Failed to retrieve games" });
    }
});
// Création d'un jeu
app.get("/games/new", requireLogin, async (req, res) =>
{
    try
    {
        const account = await findPublisherAccount(req.session.user.id);
        if (account?.role !== "editeur")
        {
            return res.status(403).send("Only accounts linked to a publisher can create games.");
        }

        const studios = await db.select().from(StudioTable);
        const tags = await db.select().from(TagTable);
        res.render("game/new", {account, studios, tags});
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
                                            studio: { id: StudioTable.studio_id, name: StudioTable.name },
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
    const { username, email, password, publisher_name, publisher_description } = req.body;
    try {
        const hash = await bcrypt.hash(password, 10);

        let publisherId = null;
        if (publisher_name && publisher_name.trim() !== "") {
            const [publisher] = await db.insert(PublisherTable)
                .values({ name: publisher_name.trim(), description: publisher_description || "" })
                .returning({ id: PublisherTable.publisher_id });
            publisherId = publisher.id;
        }

        const [user] = await db.insert(UserTable).values({ username, email, password: hash, publisher: publisherId }).returning({ id: UserTable.user_id, username: UserTable.username, publisher: UserTable.publisher }); // Plus long tu meurre Sorry pas Sorry

        req.session.user = user; // contient maintenant { id, username, publisher }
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
            publisher: user.publisher,   // null si ce n'est pas un studio
            isAdmin: user.role === "admin",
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
async function requireAdmin(req, res, next)
{
    // On récupère les informations de l'utilisateur
    const [account] = await db.select({role: UserTable.role})
                             .from(UserTable)
                             .where(eq(UserTable.user_id, req.session.user.id));
    if (account?.role !== "admin")
    {
        return res.sendStatus(403);
    }
    return next();
}

app.get("/profils", requireLogin, async (req, res) => {
    try {
        const [profile] = await db.select({
                username: UserTable.username,
                email: UserTable.email,
                publisherId: PublisherTable.publisher_id,
                publisherName: PublisherTable.name,
                publisherDescription: PublisherTable.description,
                publisherCountry: PublisherTable.country,
            }).from(UserTable).leftJoin(PublisherTable, eq(UserTable.publisher, PublisherTable.publisher_id)).where(eq(UserTable.user_id, req.session.user.id));

        if (!profile) {
            return req.session.destroy(() => res.redirect("/account"));
        }

        let games = [];
        if (profile.publisherId) {
            games = await db.select().from(GameTable)
                            .where(eq(GameTable.publisher, profile.publisherId));
        }

        res.render("profils", { profile, games });
    } catch (error) {
        console.error(error);
        res.status(500).send("Impossible de charger le profil");
    }
});

app.get("/studios", async (req, res) => {
    const studios = await db.select().from(StudioTable);
    return res.render("studio/list", { studios });
});

app.get("/studios/:id", async (req, res) => {
    const studioId = Number(req.params.id);
    if (!Number.isSafeInteger(studioId) || studioId <= 0) {
        return res.sendStatus(404);
    }
    const [studio] = await db.select().from(StudioTable)
        .where(eq(StudioTable.studio_id, studioId));
    if (!studio) {
        return res.sendStatus(404);
    }
    const games = await db.select({ games_id: GameTable.games_id, title: GameTable.title })
        .from(GameTable).where(eq(GameTable.studio, studioId));
    return res.render("studio/studioDetails", { studio, games });
});

app.get("/admin/users", requireLogin, requireAdmin, async(req,res) =>
{
    const users = await db.select({id: UserTable.user_id,
                                   username: UserTable.username,
                                   email: UserTable.email,
                                   role: UserTable.role,
                                   publisherId: UserTable.publisher,
                                   publisherName: PublisherTable.name,
                                }).from(UserTable)
                                .leftJoin(PublisherTable, 
                                         eq(UserTable.publisher, 
                                         PublisherTable.publisher_id));
    const publishers = await db.select({id: PublisherTable.publisher_id,
                                        name: PublisherTable.name
                                    }).from(PublisherTable).orderBy(PublisherTable.name);
    const currentUserId = req.session.user.id;
const userRows = users.map(user => 
    ({
        ...user,
        canChangeRole: user.id !== currentUserId,
        isUser: user.role === "user",
        isPublisher: user.role === "editeur",
        isAdmin: user.role === "admin",
        publisherOptions: publishers.map(publisher => ({
        ...publisher,
        selected: publisher.id === user.publisherId
    }))
}));
app.post("/admin/users/:id/role", requireLogin, requireAdmin, async (req, res) => 
{
    const id = Number(req.params.id);
    const role = req.body?.role;

    if (!Number.isSafeInteger(id) || id <= 0 || !["user", "editeur", "admin"].includes(role)) 
    {
        return res.sendStatus(400);
    }

    if (id === Number(req.session.user.id)) 
    {
        return res.status(403).send("You cannot modify your own role.");
    }

    const publisherId = role === "editeur" ? Number(req.body?.publisherId) : null;

    if (publisherId !== null && (!Number.isSafeInteger(publisherId) || publisherId <= 0)) 
    {
        return res.status(400).send("Choisis un éditeur.");
    }

    const result = await db.transaction(async tx => 
    {
        if (publisherId !== null) 
        {
            const [publisher] = await tx.select({ id: PublisherTable.publisher_id })
                .from(PublisherTable)
                .where(eq(PublisherTable.publisher_id, publisherId));

            if (!publisher) return "publisher-not-found";
        }

        const [updated] = await tx.update(UserTable)
                                  .set({ role, publisher: publisherId })
                                  .where(eq(UserTable.user_id, id))
                                  .returning({ id: UserTable.user_id });

        return updated ? "updated" : "user-not-found";
    });

    if (result === "publisher-not-found") 
    {
        return res.status(400).send("Cet éditeur n’existe plus.");
    }
    if (result === "user-not-found") return res.sendStatus(404);

    return res.redirect(303, "/admin/users");
});

return res.render("admin/users", { users: userRows });
})
function readPublisherForm(body = {}) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const country = typeof body.country === "string" ? body.country.trim() : "";

    return { name, description, country: country || null };
}

app.get("/admin/publishers", requireLogin, requireAdmin, async (req, res) => {
    const publishers = await db.select().from(PublisherTable).orderBy(PublisherTable.name);
    return res.render("admin/publishers", { publishers });
});

app.post("/admin/publishers", requireLogin, requireAdmin, async (req, res) => {
    const publisher = readPublisherForm(req.body);

    if (!publisher.name || !publisher.description) {
        return res.status(400).send("Renseigne le nom et la description.");
    }

    await db.insert(PublisherTable).values(publisher);
    return res.redirect(303, "/admin/users");
});

app.post("/admin/publishers/:id/edit", requireLogin, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const publisher = readPublisherForm(req.body);

    if (!Number.isSafeInteger(id) || id <= 0 || !publisher.name || !publisher.description) {
        return res.sendStatus(400);
    }

    const [updated] = await db.update(PublisherTable)
        .set(publisher)
        .where(eq(PublisherTable.publisher_id, id))
        .returning({ id: PublisherTable.publisher_id });

    if (!updated) return res.sendStatus(404);
    return res.redirect(303, "/admin/publishers");
});

app.post("/admin/publishers/:id/delete", requireLogin, requireAdmin, async (req, res) => 
{
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400);

    const result = await db.transaction(async tx => 
    {
        const [linkedUser] = await tx.select({ id: UserTable.user_id }).from(UserTable).where(eq(UserTable.publisher, id)).limit(1);

        const [linkedGame] = await tx.select({ id: GameTable.games_id }).from(GameTable).where(eq(GameTable.publisher, id)).limit(1);

        if (linkedUser || linkedGame) return "linked";

        const [deleted] = await tx.delete(PublisherTable)
                                  .where(eq(PublisherTable.publisher_id, id))
                                  .returning({ id: PublisherTable.publisher_id });

        return deleted ? "deleted" : "not-found";
    });

    if (result === "linked") 
    {
        return res.status(409).send("Réattribue les comptes et les jeux de cet éditeur avant de le supprimer.");
    }
    if (result === "not-found") return res.sendStatus(404);

    return res.redirect(303, "/admin/publishers");
});
function readPublisherForm(body = {}) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const country = typeof body.country === "string" ? body.country.trim() : "";

    return { name, description, country: country || null };
}

app.get("/admin/publishers", requireLogin, requireAdmin, async (req, res) => {
    const publishers = await db.select().from(PublisherTable).orderBy(PublisherTable.name);
    return res.render("admin/publishers", { publishers });
});

app.post("/admin/publishers", requireLogin, requireAdmin, async (req, res) => {
    const publisher = readPublisherForm(req.body);

    if (!publisher.name || !publisher.description) {
        return res.status(400).send("Renseigne le nom et la description.");
    }

    await db.insert(PublisherTable).values(publisher);
    return res.redirect(303, "/admin/users");
});

app.post("/admin/publishers/:id/edit", requireLogin, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const publisher = readPublisherForm(req.body);

    if (!Number.isSafeInteger(id) || id <= 0 || !publisher.name || !publisher.description) {
        return res.sendStatus(400);
    }

    const [updated] = await db.update(PublisherTable)
        .set(publisher)
        .where(eq(PublisherTable.publisher_id, id))
        .returning({ id: PublisherTable.publisher_id });

    if (!updated) return res.sendStatus(404);
    return res.redirect(303, "/admin/publishers");
});

app.post("/admin/publishers/:id/delete", requireLogin, requireAdmin, async (req, res) => 
{
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400);

    const result = await db.transaction(async tx => 
    {
        const [linkedUser] = await tx.select({ id: UserTable.user_id }).from(UserTable).where(eq(UserTable.publisher, id)).limit(1);

        const [linkedGame] = await tx.select({ id: GameTable.games_id }).from(GameTable).where(eq(GameTable.publisher, id)).limit(1);

        if (linkedUser || linkedGame) return "linked";

        const [deleted] = await tx.delete(PublisherTable)
                                  .where(eq(PublisherTable.publisher_id, id))
                                  .returning({ id: PublisherTable.publisher_id });

        return deleted ? "deleted" : "not-found";
    });

    if (result === "linked") 
    {
        return res.status(409).send("Réattribue les comptes et les jeux de cet éditeur avant de le supprimer.");
    }
    if (result === "not-found") return res.sendStatus(404);

    return res.redirect(303, "/admin/publishers");
});
function readPublisherForm(body = {}) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const country = typeof body.country === "string" ? body.country.trim() : "";

    return { name, description, country: country || null };
}

app.get("/admin/publishers", requireLogin, requireAdmin, async (req, res) => {
    const publishers = await db.select().from(PublisherTable).orderBy(PublisherTable.name);
    return res.render("admin/publishers", { publishers });
});

app.post("/admin/publishers", requireLogin, requireAdmin, async (req, res) => {
    const publisher = readPublisherForm(req.body);

    if (!publisher.name || !publisher.description) {
        return res.status(400).send("Renseigne le nom et la description.");
    }

    await db.insert(PublisherTable).values(publisher);
    return res.redirect(303, "/admin/users");
});

app.post("/admin/publishers/:id/edit", requireLogin, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const publisher = readPublisherForm(req.body);

    if (!Number.isSafeInteger(id) || id <= 0 || !publisher.name || !publisher.description) {
        return res.sendStatus(400);
    }

    const [updated] = await db.update(PublisherTable)
        .set(publisher)
        .where(eq(PublisherTable.publisher_id, id))
        .returning({ id: PublisherTable.publisher_id });

    if (!updated) return res.sendStatus(404);
    return res.redirect(303, "/admin/publishers");
});

app.post("/admin/publishers/:id/delete", requireLogin, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400);

    const result = await db.transaction(async tx => {
        const [linkedUser] = await tx.select({ id: UserTable.user_id })
                                     .from(UserTable).where(eq(UserTable.publisher, id)).limit(1);

        const [linkedGame] = await tx.select({ id: GameTable.games_id })
                                    .from(GameTable).where(eq(GameTable.publisher, id)).limit(1);

        if (linkedUser || linkedGame) return "linked";

        const [deleted] = await tx.delete(PublisherTable)
                                  .where(eq(PublisherTable.publisher_id, id))
                                  .returning({ id: PublisherTable.publisher_id });

        return deleted ? "deleted" : "not-found";
    });

    if (result === "linked") 
    {
        return res.status(409).send("Réattribue les comptes et les jeux de cet éditeur avant de le supprimer.");
    }
    if (result === "not-found") return res.sendStatus(404);

    return res.redirect(303, "/admin/publishers");
});

app.listen(PORT, () => 
{
    console.log(`Server is running on http://localhost:${PORT}`);
});
