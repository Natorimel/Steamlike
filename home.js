const path = require("node:path");
const { eq, inArray, and, sql } = require("drizzle-orm"); // Importation des fonctions de Drizzle ORM pour construire les requêtes SQL


const express = require("express");
const bodyParser = require("body-parser");
const bcrypt = require("bcryptjs"); // Importation de bcryptjs pour le hachage et la vérification des mots de passe
const session = require("express-session");
const hbs = require("hbs");

const db = require("./db");
const { GameTable, StudioTable, PublisherTable, TagTable, GameTagTable, UserTable, UserGameTable } = require("./db/schema");

const PORT = 3000;
const viewsDirectory = path.join(__dirname, "views");
const app = express();

app.set("view engine", "hbs");
app.set("views", viewsDirectory);
// Enregistrement des composants Handlebars réutilisables (partials)
hbs.registerPartials(path.join(viewsDirectory, "partials"));

// Mise à disposition des fichiers statiques (CSS, JavaScript, images)
app.use(express.static(viewsDirectory));

// Récupération et interprétation des données envoyées par les formulaires
app.use(bodyParser.urlencoded({ extended: true }));

// Configuration de la gestion des sessions utilisateurs
app.use(session({
    secret: process.env.SESSION_SECRET || "change-moi-en-dev", // Clé secrète pour signer les cookies de session
    // Le cookie de session n’est pas renvoyé si la session n’a pas été modifiée.
    resave: false,
    saveUninitialized: false,
}));

// Middleware permettant de récupérer les droits de l'utilisateur connecté
// afin de gérer l'affichage du menu et l'accès aux routes protégées
app.use(async (req, res, next) =>  
{
    // Récupération des informations de l'utilisateur connecté depuis la base de données
    const user = req.session.user;
    // Vérification si l'utilisateur est connecté
    if (user) 
    {
        // Récupération des informations de l'utilisateur depuis la base de données
        const [account] = await db.select(
        {
            role: UserTable.role,
            publisherId: PublisherTable.publisher_id,
            publisherName: PublisherTable.name,
        })
            .from(UserTable)
            // Jointure avec la table PublisherTable pour récupérer les informations de l'éditeur associé à l'utilisateur
            .leftJoin(PublisherTable, eq(UserTable.publisher, PublisherTable.publisher_id))
            // Filtrage pour ne récupérer que les informations de l'utilisateur connecté
            .where(eq(UserTable.user_id, user.id));
        // Stockage des informations de l'utilisateur dans la requête pour un accès ultérieur
        req.account = account;

        // Détermination des droits de l'utilisateur connecté
        const isPublisher = account?.role === "editeur" && account.publisherId != null;
        const isAdmin = account?.role === "admin";

        // Transmission des informations et des permissions aux vues Handlebars

        res.locals.user = 
        {
            ...user,
            isPublisher,
            isAdmin,
            isUser: account?.role === "user",
            canCreateStudio: isAdmin || isPublisher,
        };
    }
    // Passage au middleware ou à la route suivante
    return next();
});

function requireLogin(req, res, next) 
// Vérifie si l'utilisateur est connecté avant d'accéder à certaines routes
{
    if (!req.session.user)
    {
        return res.redirect("/account");
    }
    return next();
}

function requirePublisher(req, res, next) 
// Vérifie si l'utilisateur connecté est un éditeur avant d'accéder à certaines routes
{
    if (!res.locals.user?.isPublisher) 
    {
        return res.status(403).send("Only accounts linked to a publisher can create games.");
    }
    return next();
}

function requireAdmin(req, res, next) 
// Vérifie si l'utilisateur connecté est un administrateur avant d'accéder à certaines routes
{
    if (req.account?.role !== "admin") return res.sendStatus(403);
    return next();
}

function requireStudioCreator(req, res, next) 
// Vérifie si l'utilisateur connecté a les droits pour créer un studio avant d'accéder à certaines routes
{
    if (!res.locals.user?.canCreateStudio) return res.sendStatus(403);
    return next();
}

function isValidId(id) 
// Vérifie si l'identifiant fourni est un entier positif sûr
{
    return Number.isSafeInteger(id) && id > 0;
}

// Un champ absent ou envoyé plusieurs fois n'est pas une chaîne valide.
function trimFormField(value) 
{
    if (typeof value !== "string") 
    {
        return "";
    }
    return value.trim();
}

function formatReleaseDate(date) 
// Le fuseau du serveur ne doit pas décaler la date de sortie.
{
    return date?.toLocaleDateString("fr-FR", { timeZone: "UTC" });
}

// Accueil

app.get("/", async (req, res) => 
{
    // Récupération de tous les jeux depuis la base de données
    const games = await db.select().from(GameTable);
    res.render("home", { games });
});

// Compte et profil

app.get("/account", (req, res) => 
{
    res.render("account");
});

app.post("/inscrire", async (req, res) => 
{
    // Récupération des informations du formulaire d'inscription
    const { username, email, password } = req.body;
    try
    {
        // Hachage du mot de passe pour le stocker de manière sécurisée dans la base de données
        const hash = await bcrypt.hash(password, 10);
        // Insertion des données dans la table utilisayreur et récupération des informations de l'utilisateur créé
        const [user] = await db.insert(UserTable)
            .values({ username, email, password: hash })
            .returning({
                id: UserTable.user_id,
                username: UserTable.username,
                publisher: UserTable.publisher,
            });

        req.session.user = user;
        res.redirect("/profils");
    } 
    catch (error)
    // Si une erreur survient lors de l'inscription (par exemple, email déjà utilisé), on affiche un message d'erreur à l'utilisateur
    {
        console.error(error);
        res.status(400).render("account", { registrationError: "Inscription impossible (email déjà utilisé ?)" });
    }
});

app.post("/connexion", async (req, res) => 
{
    // Récupération des informations du formulaire de connexion
    const { email, password } = req.body;
    try 
    {
        // Récupération de l'utilisateur correspondant à l'email fourni depuis la base de données
        const [user] = await db.select().from(UserTable).where(eq(UserTable.email, email));
        const ok = user && await bcrypt.compare(password, user.password);

        if (!ok) 
        {
            return res.status(401).render("account", { loginError: "Email ou mot de passe incorrect" });
        }
        // Si la connexion est réussie, on stocke les informations de l'utilisateur dans la session et on le redirige vers son profil
        req.session.user = {
                                id: user.user_id,
                                username: user.username,
                                publisher: user.publisher,
                            };
        res.redirect("/profils");
    } 
    catch (error) 
    // Si une erreur survient lors de la connexion (par exemple, problème de base de données), on affiche un message d'erreur à l'utilisateur
    {
        console.error(error);
        res.status(500).render("account", { loginError: "Erreur serveur" });
    }
});

app.post("/deconnexion", (req, res) => 
// Déconnexion de l'utilisateur en détruisant la session et redirection vers la page d'accueil
{
    req.session.destroy(() => res.redirect("/"));
});

app.get("/profils", requireLogin, async (req, res) => 
{
    // Affichage du profil unique de l'utilisateur connecté, avec ses informations et les jeux associés à son éditeur (si applicable)
    try 
    {
        // Récupération des informations de l'utilisateur connecté et de son éditeur (si applicable) depuis la base de données
        const [profile] = await db.select({
            username: UserTable.username,
            email: UserTable.email,
            publisherId: PublisherTable.publisher_id,
            publisherName: PublisherTable.name,
            publisherDescription: PublisherTable.description,
            publisherCountry: PublisherTable.country,
        })
            .from(UserTable)
            .leftJoin(PublisherTable, eq(UserTable.publisher, PublisherTable.publisher_id))
            .where(eq(UserTable.user_id, req.session.user.id));
        // Si il n'y a pas de profil trouvé, on détruit la session et on redirige vers la page de connexion
        if (!profile) 
        {
            return req.session.destroy(() => res.redirect("/account"));
        }
        // Récupération des jeux associés à l'éditeur de l'utilisateur connecté (si applicable)
        let games = [];
        if (profile.publisherId) 
        {
            games = await db.select().from(GameTable).where(eq(GameTable.publisher, profile.publisherId));
        }
        // Récupération des jeux sauvegardés par l'utilisateur connecté (si applicable)
        let savedGames = [];
        if (res.locals.user?.isUser) 
        {
            savedGames = await db.select({ id: GameTable.games_id, title: GameTable.title })
                .from(UserGameTable)
                .innerJoin(GameTable, eq(UserGameTable.gameId, GameTable.games_id))
                .where(eq(UserGameTable.userId, req.session.user.id))
                .orderBy(GameTable.title);
        }
        res.render("profils", { profile, games, savedGames });
    } 
    catch (error) 
    // Si une erreur survient lors du chargement du profil, on affiche un message d'erreur à l'utilisateur
    {
        console.error(error);
        res.status(500).send("Impossible de charger le profil");
    }
});

// Catalogue et création de jeux

app.get("/games", async (req, res) => 
{
    try 
    {
        // Récupération de tous les jeux depuis la base de données
        const games = await db.select().from(GameTable);
        const savedIds = new Set(); // Ensemble pour stocker les identifiants des jeux sauvegardés par l'utilisateur connecté
        // Si l'utilisateur est connecté et a le rôle "user", on récupère les jeux sauvegardés par cet utilisateur
        if (res.locals.user?.isUser) 
        {
            const savedGames = await db.select({ id: UserGameTable.gameId })
                .from(UserGameTable)
                .where(eq(UserGameTable.userId, req.session.user.id));
            for (const game of savedGames) 
            {
                savedIds.add(game.id);
            }
        }
        return res.render("game/listGame", 
        {
            // On mappe les jeux pour ajouter des informations supplémentaires : si l'utilisateur peut gérer le jeu (s'il est éditeur et que le jeu appartient à son éditeur) et si le jeu est sauvegardé par l'utilisateur
            games: games.map(game => 
            ({
                ...game,
                canManage: res.locals.user?.isPublisher && game.publisher === req.account.publisherId,
                isSaved: savedIds.has(game.games_id),
            })),
        });
    } 
    catch (error)
    {
        // Si une erreur survient lors de la récupération des jeux, on affiche un message d'erreur à l'utilisateur
        console.error(error);
        return res.status(500).json({ error: "Failed to retrieve games" });
    }
});

// La route du formulaire précède /games/:id pour réserver le chemin /games/new.

app.get("/games/new", requireLogin, requirePublisher, async (req, res) => {
    try 
    // Récupération des studios et des genres depuis la base de données pour afficher le formulaire de création d'un nouveau jeu
    {
        const studios = await db.select().from(StudioTable);
        const tags = await db.select().from(TagTable);
        return res.render("game/newGame", { account: req.account, studios, tags });
    } 
    catch (error) 
    {
        console.error(error);
        return res.status(500).json({ error: "Failed to display the form" });
    }
});

app.post("/game", requireLogin, requirePublisher, async (req, res) => 
{
    // Récupération des données du formulaire de création d'un nouveau jeu
    const { title, release, studio, tags } = req.body ?? {};
    // Validation et nettoyage des données du formulaire
    const gameTitle = trimFormField(title);
    const releaseDate = new Date(release);
    const studioId = Number(studio);
    const tagIds = [...new Set([tags ?? []].flat().map(Number))]; 

    // Le contrôle UTC détecte les dates invalides normalisées par JavaScript.
    const validRelease = typeof release === "string" && /^\d{4}-\d{2}-\d{2}$/.test(release) &&
        !Number.isNaN(releaseDate.getTime()) &&
        releaseDate.toISOString().slice(0, 10) === release;
    
    // Vérification de la validité des données du formulaire : titre, date de sortie, studio et genres
    if (!gameTitle || !validRelease || !isValidId(studioId) || !tagIds.every(isValidId)) 
    {
        return res.status(400).send("Please check the title, release date, studio, and genres.");
    }

    try 
    {
        // Le jeu et ses genres sont enregistrés dans la même transaction.
        const gameId = await db.transaction(async (tx) => {
            const [selectedStudio] = await tx.select({ id: StudioTable.studio_id })
                .from(StudioTable)
                .where(eq(StudioTable.studio_id, studioId));

            if (!selectedStudio) return null;

            if (tagIds.length > 0) 
            {
                const selectedTags = await tx.select({ id: TagTable.tag_id })
                    .from(TagTable)
                    .where(inArray(TagTable.tag_id, tagIds));

                if (selectedTags.length !== tagIds.length) return null;
            }

            const [game] = await tx.insert(GameTable)
                .values({
                    title: gameTitle,
                    release: releaseDate,
                    studio: studioId,
                    publisher: req.account.publisherId,
                }).returning({ id: GameTable.games_id });

            if (tagIds.length > 0) 
            {
                await tx.insert(GameTagTable).values(tagIds.map(tagId => ({ game_id: game.id, tag_id: tagId })));
            }

            return game.id;
        });

        if (gameId === null) 
        {
            return res.status(400).send("The selected studio or one of the selected genres could not be found.");
        }
        
        return res.redirect(303, `/games/${gameId}`);
    } catch (error) {
        console.error(error);
        return res.status(500).send("Unable to save the game.");
    }
});
// Les formulaires indiquent leur provenance. Le serveur fixe la destination.
function gameListReturnPath(source, gameId) 
{
    if (source === "catalogue") return "/games";
    if (source === "profile") return "/profils#ma-liste";
    return `/games/${gameId}`;
}

app.post("/games/:id/add-to-list", requireLogin, async (req, res) => 
{
    // Vérification que l'utilisateur est connecté et a le rôle "user" avant d'ajouter un jeu à sa liste personnelle
    if (!res.locals.user?.isUser) return res.sendStatus(403);
    const gameId = Number(req.params.id);
    if (!isValidId(gameId)) return res.sendStatus(404);

    const added = await db.transaction(async (tx) => 
    {
        const [game] = await tx.select({ id: GameTable.games_id })
            .from(GameTable)
            .where(eq(GameTable.games_id, gameId));
    
        if (!game) return false;

        // La clé utilisateur-jeu évite les doublons en cas de double clic.
        await tx.insert(UserGameTable)
            .values({ userId: req.session.user.id, gameId })
            .onConflictDoNothing();
        return true;
    });

    if (!added) return res.sendStatus(404);
    return res.redirect(303, gameListReturnPath(req.body?.source, gameId));
});

app.post("/games/:id/remove-from-list", requireLogin, async (req, res) => 
{
    // Vérification que l'utilisateur est connecté et a le rôle "user" avant de supprimer un jeu de sa liste personnelle
    if (!res.locals.user?.isUser) return res.sendStatus(403);
    const gameId = Number(req.params.id);
    if (!isValidId(gameId)) return res.sendStatus(404);

    // Le même jeu peut figurer dans plusieurs listes personnelles.
    await db.delete(UserGameTable).where(and(
        eq(UserGameTable.userId, req.session.user.id),
        eq(UserGameTable.gameId, gameId)
    ));

    return res.redirect(303, gameListReturnPath(req.body?.source, gameId));
});
// Page personnelle de l'éditeur
app.get("/games/my-games", requireLogin, requirePublisher, async (req, res) => 
{
    try 
    {
        const publisherFilter = eq(GameTable.publisher, req.account.publisherId);
        const games = await db.select({
            games_id: GameTable.games_id,
            title: GameTable.title,
            release: GameTable.release,
            studio: { name: StudioTable.name },
            publisher: { name: PublisherTable.name },
            legacyTag: { name: TagTable.name },
        })
            .from(GameTable)
            .leftJoin(StudioTable, eq(GameTable.studio, StudioTable.studio_id))
            .innerJoin(PublisherTable, eq(GameTable.publisher, PublisherTable.publisher_id))
            .leftJoin(TagTable, eq(GameTable.tag_1, TagTable.tag_id))
            .where(publisherFilter);

        const gameTags = await db.selectDistinct({ gameId: GameTagTable.game_id, name: TagTable.name })
            .from(GameTagTable)
            .innerJoin(GameTable, eq(GameTagTable.game_id, GameTable.games_id))
            .innerJoin(TagTable, eq(GameTagTable.tag_id, TagTable.tag_id))
            .where(publisherFilter)
            .orderBy(TagTable.name);

        const tagsByGame = new Map();
        for (const { gameId, name } of gameTags) 
        // On regroupe les genres par jeu pour faciliter l'affichage dans la vue
        {
            if (!tagsByGame.has(gameId)) tagsByGame.set(gameId, []);
            tagsByGame.get(gameId).push({ name });
        }

        const formattedGames = games.map(({ legacyTag, ...game }) => 
        {
            let tags = tagsByGame.get(game.games_id);
            // Les anciens jeux peuvent encore avoir leur genre dans la table games.
            if (!tags) 
            {
                tags = [];
                if (legacyTag) 
                {
                    tags.push(legacyTag);
                }
            }
            return { ...game, release: formatReleaseDate(game.release), tags };
        });

        return res.render("game/myGames", { games: formattedGames });
    } 
    catch (error) 
    {
        console.error(error);
        return res.status(500).send("Unable to load the publisher's games.");
    }
});
// Suppression d'un jeu par l'éditeur
app.post("/games/:id/delete", requireLogin, requirePublisher, async (req, res) => 
{
    const gameId = Number(req.params.id);
    if (!isValidId(gameId)) 
    {
        return res.sendStatus(400);
    }
    // On vérifie que le jeu appartient bien à l'éditeur connecté avant de le supprimer.
    const ownedGame = and(
        eq(GameTable.games_id, gameId),
        eq(GameTable.publisher, req.account.publisherId)
    );

    try 
    {
        const deleted = await db.transaction(async (tx) => 
        {
            const [game] = await tx.select({ id: GameTable.games_id })
                .from(GameTable)
                .where(ownedGame);

            if (!game) {
                return false;
            }

            await tx.delete(GameTagTable)
                .where(eq(GameTagTable.game_id, game.id));
            await tx.delete(UserGameTable)
                .where(eq(UserGameTable.gameId, game.id));

            await tx.delete(GameTable).where(ownedGame);
            return true;
        });

        if (!deleted) 
        {
            return res.sendStatus(404);
        }

        if (req.body?.fromCatalogue === "1") {
            return res.redirect(303, "/games");
        }
        return res.redirect(303, "/games/my-games");
    } 
    catch (error) 
    {
        console.error(error);
        return res.status(500).send("Unable to delete the game.");
    }
});
// Modification d'un jeu par l'éditeur
// Affichage du formulaire de modification d'un jeu
app.get("/games/:id/edit", requireLogin, requirePublisher, async (req, res) =>
{
    const gameId = Number(req.params.id);
    if (!isValidId(gameId)) 
    {
        return res.sendStatus(400);
    }

    const ownedGame = and(
        eq(GameTable.games_id, gameId),
        eq(GameTable.publisher, req.account.publisherId)
    );

    try 
    {
        const [game] = await db.select({
            id: GameTable.games_id,
            title: GameTable.title,
            release: GameTable.release,
            studio: { id: StudioTable.studio_id, name: StudioTable.name },
            publisher: PublisherTable.name,
        })
            .from(GameTable)
            .leftJoin(StudioTable, eq(GameTable.studio, StudioTable.studio_id))
            .leftJoin(PublisherTable, eq(GameTable.publisher, PublisherTable.publisher_id))
            .where(ownedGame);

        if (!game) 
        {
            return res.sendStatus(404);
        }

        const tags = await db.select({
            tag_id: TagTable.tag_id,
            name: TagTable.name,
        }).from(TagTable);

        const gameTags = await db.select({ tagId: GameTagTable.tag_id })
                                .from(GameTagTable)
                                .where(eq(GameTagTable.game_id, gameId));

        const selectedTagIds = new Set(gameTags.map(({ tagId }) => tagId));

        const studios = await db.select({studio_id: StudioTable.studio_id, name: StudioTable.name}).from(StudioTable);

        return res.render("game/editGame", {
            game: {
                ...game,
                release: game.release?.toISOString().slice(0, 10) ?? "",
            },
            studios: studios.map(studio => ({
                ...studio,
                selected: studio.studio_id === game.studio?.id,
            })),
            tags: tags.map(tag => ({
                ...tag,
                selected: selectedTagIds.has(tag.tag_id),
            })),
        });
    } 
    catch (error) 
    {
        console.error(error);
        return res.status(500).send("Unable to load the game details.");
    }
});

app.post("/games/:id/edit", requireLogin, requirePublisher, async (req, res) => {
    const gameId = Number(req.params.id);
    if (!isValidId(gameId)) {
        return res.sendStatus(400);
    }

    const { title, release, studio, tags } = req.body ?? {};
    const gameTitle = trimFormField(title);
    const releaseDate = new Date(release);
    const studioId = Number(studio);
    const tagIds = [...new Set([tags ?? []].flat().map(Number))];
    // Le contrôle UTC détecte les dates invalides normalisées par JavaScript.
    const validRelease =
        typeof release === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(release) &&
        !Number.isNaN(releaseDate.getTime()) &&
        releaseDate.toISOString().slice(0, 10) === release;

    // Vérification de la validité des données du formulaire : titre, date de sortie, studio et genres
    if (!gameTitle || !validRelease || !isValidId(studioId) || !tagIds.every(isValidId)) 
    {
        return res.status(400).send("Please check the title, release date, studio, and genres.");
    }
    // On vérifie que le jeu appartient bien à l'éditeur connecté avant de le modifier.
    const ownedGame = and(
        eq(GameTable.games_id, gameId),
        eq(GameTable.publisher, req.account.publisherId)
    );

    try 
{
        const result = await db.transaction(async (tx) => 
        {
            const [selectedStudio] = await tx.select({ id: StudioTable.studio_id })
                .from(StudioTable)
                .where(eq(StudioTable.studio_id, studioId));

            if (!selectedStudio) 
            {
                return "invalid-selection";
            }

            if (tagIds.length > 0) 
            {
                const selectedTags = await tx.select({ id: TagTable.tag_id })
                    .from(TagTable)
                    .where(inArray(TagTable.tag_id, tagIds));

                if (selectedTags.length !== tagIds.length) 
                {
                    return "invalid-selection";
                }
            }

            const [updatedGame] = await tx.update(GameTable)
                .set({ title: gameTitle, release: releaseDate, studio: studioId })
                .where(ownedGame)
                .returning({ id: GameTable.games_id });

            if (!updatedGame) 
            {
                return "not-found";
            }

            await tx.delete(GameTagTable)
                .where(eq(GameTagTable.game_id, updatedGame.id));

            if (tagIds.length > 0) 
            {
                await tx.insert(GameTagTable).values(
                    tagIds.map(tagId => ({game_id: updatedGame.id,tag_id: tagId,}))
                );
            }

            return "updated";
        });

        if (result === "not-found") 
        {
            return res.sendStatus(404);
        }

        if (result === "invalid-selection") 
        {
            return res.status(400).send("The selected studio or one of the selected genres could not be found.");
        }

        return res.redirect(303, "/games/my-games");
    } 
    catch (error) 
    {
        console.error(error);
        return res.status(500).send("Unable to update the game.");
    }
});


app.get("/games/:id", async (req, res) => 
{
    const gameId = Number(req.params.id);

    try 
    {
        const [game] = await db.select({
            games_id: GameTable.games_id,
            title: GameTable.title,
            release: GameTable.release,
            studio: { id: StudioTable.studio_id, name: StudioTable.name },
            publisher: { id: PublisherTable.publisher_id, name: PublisherTable.name },
        })
            .from(GameTable)
            .leftJoin(StudioTable, eq(GameTable.studio, StudioTable.studio_id))
            .leftJoin(PublisherTable, eq(GameTable.publisher, PublisherTable.publisher_id))
            .where(eq(GameTable.games_id, gameId));

        if (!game) return res.render("game/listGame", { games: [] });

        const tags = await db.select({ name: TagTable.name })
            .from(GameTagTable)
            .innerJoin(TagTable, eq(GameTagTable.tag_id, TagTable.tag_id))
            .where(eq(GameTagTable.game_id, gameId));

        game.release = formatReleaseDate(game.release);
        let isSaved = false;
        if (res.locals.user?.isUser) {
            const [savedGame] = await db.select({ id: UserGameTable.gameId })
                .from(UserGameTable)
                .where(and(eq(UserGameTable.userId, req.session.user.id), eq(UserGameTable.gameId, gameId)));
            isSaved = Boolean(savedGame);
        }
        return res.render("game/detailsGame", { game, tags, isSaved });
    } 
    catch (error) 
    {
        console.error(error);
        return res.status(500).json({ error: "Failed to retrieve game details" });
    }
});
async function loadStudioDirectory() 
{
    const studios = await db.select().from(StudioTable);
    const collator = new Intl.Collator("fr", { sensitivity: "base" });
    return { studios: studios.sort((a, b) => collator.compare(a.name, b.name)) };
}

app.get("/studios", async (req, res) => 
{
    return res.render("studio/listStudio", await loadStudioDirectory()); // On charge la liste des studios et on les passe à la vue pour affichage
});
app.get("/studio/new", requireLogin, requireStudioCreator, (req, res) => 
{
    return res.render("studio/newStudio");
});

app.post("/studio/new", requireLogin, requireStudioCreator, async (req, res) => 
{
    const studio = readOrganizationForm(req.body);
    if (!studio.name || !studio.description) 
    // Si le nom ou la description du studio n'est pas renseigné, on renvoie un message d'erreur à l'utilisateur et on réaffiche le formulaire avec les données précédemment saisies
    {
        return res.status(400).render("studio/newStudio", 
        {
            studio,
            error: "Renseigne le nom et la description.",
        });
    }

    await db.insert(StudioTable).values(studio);
    return res.redirect(303, "/studios");
});

app.get("/studios/:id", async (req, res) => 
{
    const studioId = Number(req.params.id);
    if (!isValidId(studioId)) 
    {
        return res.sendStatus(404);
    }
    const [studio] = await db.select().from(StudioTable).where(eq(StudioTable.studio_id, studioId));
    if (!studio) 
    {
        return res.sendStatus(404);
    }
    const games = await db.select({ games_id: GameTable.games_id, title: GameTable.title }).from(GameTable).where(eq(GameTable.studio, studioId));

    return res.render("studio/detailsStudio", { studio, games });
});

app.get("/publishers", async (req, res) => 
{
    const publishers = await db.select().from(PublisherTable).orderBy(PublisherTable.name);
    return res.render("publisher/listPublisher", { publishers });
});

app.get("/publishers/:id", async (req, res) =>
{
    const id = Number(req.params.id);
    if (!isValidId(id)) return res.sendStatus(404);

    const [publisher] = await db.select().from(PublisherTable)
        .where(eq(PublisherTable.publisher_id, id));
    if (!publisher) return res.sendStatus(404);

    const games = await db.select({ games_id: GameTable.games_id, title: GameTable.title })
        .from(GameTable)
        .where(eq(GameTable.publisher, id))
        .orderBy(GameTable.title);
    return res.render("publisher/detailsPublisher", { publisher, games });
});

// Genres

app.get("/genders", async (req, res) => 
{
    return renderGenreList(res);
});

async function renderGenreList(res, error) 
{
    const genres = await db.select().from(TagTable).orderBy(TagTable.name);
    return res.render("gender/listGender", { genres, error });
}

app.get("/genders/:id", async (req, res) => 
{
    const id = Number(req.params.id);
    if (!isValidId(id)) return res.sendStatus(404);

    const [genre] = await db.select()
        .from(TagTable)
        .where(eq(TagTable.tag_id, id));

    if (!genre) return res.sendStatus(404);

    const games = await db.selectDistinct({
        games_id: GameTable.games_id,
        title: GameTable.title,
    })
        .from(GameTagTable)
        .innerJoin(GameTable, eq(GameTable.games_id, GameTagTable.game_id))
        .where(eq(GameTagTable.tag_id, id))
        .orderBy(GameTable.title);

    return res.render("gender/detailsGender", { genre, games });
});

// Administration

app.use("/admin", requireLogin, requireAdmin);

app.get("/admin/genders/new", (req, res) => 
{
    return res.render("gender/genderForm");
});

app.post("/admin/genders", async (req, res) => 
{
    const { name, description } = readOrganizationForm(req.body);
    const genre = { name, description };

    if (!name || !description) 
    {
        return res.status(400).render("gender/genderForm", 
        {
            genre,
            error: "Renseigne le nom et la description.",
        });
    }

    await db.insert(TagTable).values(genre);
    return res.redirect(303, "/genders");
});

app.get("/admin/genders/:id/edit", async (req, res) => 
{
    const id = Number(req.params.id);
    if (!isValidId(id)) return res.sendStatus(404);

    const [genre] = await db.select().from(TagTable)
        .where(eq(TagTable.tag_id, id));

    if (!genre) return res.sendStatus(404);
    return res.render("gender/genderForm", { genre });
});

app.post("/admin/genders/:id/edit", async (req, res) => 
{
    const id = Number(req.params.id);
    if (!isValidId(id)) return res.sendStatus(404);

    const { name, description } = readOrganizationForm(req.body);
    if (!name || !description) {
        return res.status(400).render("gender/genderForm", {
            genre: { tag_id: id, name, description },
            error: "Renseigne le nom et la description.",
        });
    }

    const [updated] = await db.update(TagTable)
        .set({ name, description })
        .where(eq(TagTable.tag_id, id))
        .returning({ id: TagTable.tag_id });

    if (!updated) return res.sendStatus(404);
    return res.redirect(303, `/genders/${updated.id}`);
});

app.post("/admin/genders/:id/delete", async (req, res) => 
{
    const id = Number(req.params.id);
    if (!isValidId(id)) return res.sendStatus(404);

    const result = await db.transaction(async (tx) => {
        const [linkedGame] = await tx.select({ id: GameTagTable.game_id })
            .from(GameTagTable)
            .where(eq(GameTagTable.tag_id, id))
            .limit(1);
        if (linkedGame) return "linked";

        const [legacyGame] = await tx.select({ id: GameTable.games_id })
            .from(GameTable)
            .where(eq(GameTable.tag_1, id))
            .limit(1);
        if (legacyGame) return "linked";

        const [deleted] = await tx.delete(TagTable)
            .where(eq(TagTable.tag_id, id))
            .returning({ id: TagTable.tag_id });
        if (!deleted) return "not-found";
        return "deleted";
    });

    if (result === "linked") 
    {
        return renderGenreList(res.status(409), "Retire ce genre des jeux associés avant de le supprimer.");
    }
    if (result === "not-found") return res.sendStatus(404);
    return res.redirect(303, "/genders");
});

app.get("/admin/users", async (req, res) => 
{
    const users = await db.select({
        id: UserTable.user_id,
        username: UserTable.username,
        email: UserTable.email,
        role: UserTable.role,
        publisherId: UserTable.publisher,
        publisherName: PublisherTable.name,
    })
        .from(UserTable)
        .leftJoin(PublisherTable, eq(UserTable.publisher, PublisherTable.publisher_id));

    const publishers = await db.select({ id: PublisherTable.publisher_id, name: PublisherTable.name })
        .from(PublisherTable)
        .orderBy(PublisherTable.name);

    // Les indicateurs présélectionnent le rôle et l’éditeur dans chaque ligne.
    const userRows = users.map(user => ({
        ...user,
        canChangeRole: user.id !== req.session.user.id,
        isUser: user.role === "user",
        isPublisher: user.role === "editeur",
        isAdmin: user.role === "admin",
        publisherOptions: publishers.map(publisher => ({
            ...publisher,
            selected: publisher.id === user.publisherId,
        })),
    }));

    return res.render("admin/listUser", { users: userRows });
});

app.post("/admin/users/:id/role", async (req, res) => 
{
    const id = Number(req.params.id);
    const role = req.body?.role;

    if (!isValidId(id) || !["user", "editeur", "admin"].includes(role)) {
        return res.sendStatus(400);
    }

    if (id === Number(req.session.user.id)) {
        return res.status(403).send("You cannot modify your own role.");
    }

    // Un changement vers un autre rôle retire le rattachement à l’éditeur.
    let publisherId = null;
    if (role === "editeur") {
        publisherId = Number(req.body?.publisherId);
        if (!isValidId(publisherId)) {
            return res.status(400).send("Choisis un éditeur.");
        }
    }

    const result = await db.transaction(async (tx) => 
    {
        if (publisherId !== null) {
            const [publisher] = await tx.select({ id: PublisherTable.publisher_id })
                .from(PublisherTable)
                .where(eq(PublisherTable.publisher_id, publisherId));

            if (!publisher) return "publisher-not-found";
        }

        const [updated] = await tx.update(UserTable)
            .set({ role, publisher: publisherId })
            .where(eq(UserTable.user_id, id))
            .returning({ id: UserTable.user_id });

        if (!updated) return "user-not-found"; // L’utilisateur n’existe plus.
        return "updated";
    });

    if (result === "publisher-not-found") 
    {
        return res.status(400).send("Cet éditeur n’existe plus.");
    }
    if (result === "user-not-found") return res.sendStatus(404);

    return res.redirect(303, "/admin/users");
});

function readOrganizationForm(body = {})
{
    return
 {
        name: trimFormField(body.name),
        description: trimFormField(body.description),
        country: trimFormField(body.country) || null,
    };
}

app.get("/admin/publishers", async (req, res) => 
{
    const publishers = await db.select().from(PublisherTable).orderBy(PublisherTable.name);
    return res.render("admin/managePublisher", { publishers });
});

app.get("/admin/publishers/new", (req, res) => 
{
    return res.render("publisher/newPublisher");
});

app.post("/admin/publishers", async (req, res) => 
{
    const publisher = readOrganizationForm(req.body);

    if (!publisher.name || !publisher.description) {
        return res.status(400).render("publisher/newPublisher",
     {
            publisher,
            error: "Renseigne le nom et la description.",
        });
    }

    await db.insert(PublisherTable).values(publisher);
    return res.redirect(303, "/publishers");
});

app.get("/admin/publishers/:id/edit", async (req, res) => 
{
    const id = Number(req.params.id);

    if (!isValidId(id)) return res.sendStatus(404);

    const [publisher] = await db.select().from(PublisherTable)
        .where(eq(PublisherTable.publisher_id, id));

    if (!publisher) return res.sendStatus(404);

    return res.render("publisher/newPublisher", { publisher });
});

app.post("/admin/publishers/:id/edit", async (req, res) => 
{
    const id = Number(req.params.id);
    const publisher = readOrganizationForm(req.body);
    const fromCatalogue = req.body?.fromCatalogue === "1";

    if (!isValidId(id)) return res.sendStatus(400);

    if (!publisher.name || !publisher.description) 
    {
        if (!fromCatalogue) return res.sendStatus(400);

        return res.status(400).render("publisher/newPublisher",
        {
            publisher: { ...publisher, publisher_id: id },
            error: "Renseigne le nom et la description.",
        });
    }

    const [updated] = await db.update(PublisherTable)
        .set(publisher)
        .where(eq(PublisherTable.publisher_id, id))
        .returning({ id: PublisherTable.publisher_id });

    if (!updated) return res.sendStatus(404);

    if (fromCatalogue) 
    {
        return res.redirect(303, "/publishers");
    }
    return res.redirect(303, "/admin/publishers");
});

app.post("/admin/publishers/:id/delete", async (req, res) => 
{
    const id = Number(req.params.id);
    if (!isValidId(id)) return res.sendStatus(400);

    // La suppression et la vérification des rattachements restent dans la même transaction.
    const result = await db.transaction(async (tx) => 
    {
        const [linkedUser] = await tx.select({ id: UserTable.user_id })
            .from(UserTable)
            .where(eq(UserTable.publisher, id))
            .limit(1);

        if (linkedUser) return "linked";

        const [linkedGame] = await tx.select({ id: GameTable.games_id })
            .from(GameTable)
            .where(eq(GameTable.publisher, id))
            .limit(1);

        if (linkedGame) return "linked";

        const [deleted] = await tx.delete(PublisherTable)
            .where(eq(PublisherTable.publisher_id, id))
            .returning({ id: PublisherTable.publisher_id });

        if (!deleted) return "not-found";

        return "deleted";
    });

    if (result === "linked") 
    {
        if (req.body?.fromCatalogue === "1") 
        {
            const publishers = await db.select().from(PublisherTable).orderBy(PublisherTable.name);
            return res.status(409).render("publisher/listPublisher", {
                publishers,
                error: "Réattribue les comptes et les jeux de cet éditeur avant de le supprimer.",
            });
        }
        return res.status(409).send("Réattribue les comptes et les jeux de cet éditeur avant de le supprimer.");
    }
    if (result === "not-found") return res.sendStatus(404);

    if (req.body?.fromCatalogue === "1") 
    {
        return res.redirect(303, "/publishers");
    }
    return res.redirect(303, "/admin/publishers");
});

app.get("/admin/studios/:id/edit", async (req, res) => 
{
    const id = Number(req.params.id);
    if (!isValidId(id)) return res.sendStatus(404);

    const [studio] = await db.select().from(StudioTable)
        .where(eq(StudioTable.studio_id, id));
    if (!studio) return res.sendStatus(404);
    return res.render("studio/editStudio", { studio });
});

app.post("/admin/studios/:id/edit", async (req, res) => 
{
    const id = Number(req.params.id);
    const studio = readOrganizationForm(req.body);
    if (!isValidId(id)) return res.sendStatus(400);
    if (!studio.name || !studio.description) {
        return res.status(400).render("studio/editStudio", 
        {
            studio: { ...studio, studio_id: id },
            error: "Renseigne le nom et la description.",
        });
    }

    const [updated] = await db.update(StudioTable)
        .set(studio)
        .where(eq(StudioTable.studio_id, id))
        .returning({ id: StudioTable.studio_id });

    if (!updated) return res.sendStatus(404);

    return res.redirect(303, "/studios");
});

app.post("/admin/studios/:id/delete", async (req, res) => 
{
    const id = Number(req.params.id);
    if (!isValidId(id)) return res.sendStatus(400);

    const result = await db.transaction(async (tx) => {
        const [linkedGame] = await tx.select({ id: GameTable.games_id })
            .from(GameTable)
            .where(eq(GameTable.studio, id))
            .limit(1);
        if (linkedGame) return "linked";

        const [deleted] = await tx.delete(StudioTable)
            .where(eq(StudioTable.studio_id, id))
            .returning({ id: StudioTable.studio_id });
        if (!deleted) return "not-found";
        return "deleted";
    });

    if (result === "linked") 
    {
        return res.status(409).render("studio/listStudio", {
            ...await loadStudioDirectory(),
            error: "Réattribue les jeux de ce studio avant de le supprimer.",
        });
    }
    if (result === "not-found") return res.sendStatus(404);
    return res.redirect(303, "/studios");
});

// Les bases déjà installées reçoivent la table des listes avant le démarrage du serveur.
db.run(sql`
    CREATE TABLE IF NOT EXISTS user_game (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
        PRIMARY KEY (user_id, game_id)
    )
`).then(() => {
    app.listen(PORT, () => {
        console.log(`Server is running on http://localhost:${PORT}`);
    });
}).catch((error) => {
    console.error("Impossible d’initialiser les listes de jeux.", error);
    process.exitCode = 1;
});
