
const { randomBytes } = require("node:crypto");
const bcrypt = require("bcryptjs");
const db = require("./db");
const {
    GameTable,
    StudioTable,
    PublisherTable,
    TagTable,
    GameTagTable,
    UserTable
} = require("./db/schema");

// Studios
const studios = [
    {
        name: "FromSoftware",
        description: "Studio japonais spécialisé dans les jeux d'action exigeants.",
        country: "Japon"
    },
    {
        name: "CD Projekt Red",
        description: "Studio polonais connu pour ses RPG en monde ouvert.",
        country: "Pologne"
    },
    {
        name: "Nintendo EPD",
        description: "Studio interne de Nintendo spécialisé dans les jeux Nintendo.",
        country: "Japon"
    },
    {
        name: "Rockstar Games",
        description: "Studio américain spécialisé dans les jeux en monde ouvert.",
        country: "États-Unis"
    },
    {
        name: "Mojang Studios",
        description: "Studio créateur du jeu Minecraft.",
        country: "Suède"
    }
];

// Publishers
const publishers = [
    {
        name: "Bandai Namco",
        description: "Éditeur japonais de jeux vidéo.",
        country: "Japon"
    },
    {
        name: "CD Projekt",
        description: "Éditeur polonais de jeux vidéo.",
        country: "Pologne"
    },
    {
        name: "Nintendo",
        description: "Éditeur japonais de jeux vidéo.",
        country: "Japon"
    },
    {
        name: "Take-Two Interactive",
        description: "Éditeur américain de jeux vidéo.",
        country: "États-Unis"
    },
    {
        name: "Xbox Game Studios",
        description: "Éditeur de jeux vidéo appartenant à Microsoft.",
        country: "États-Unis"
    }
];

// Tags
const tags = [
    { name: "Action", description: "Jeux centrés sur les combats et les réflexes." },
    { name: "Aventure", description: "Jeux axés sur l'exploration et la découverte." },
    { name: "RPG", description: "Jeux de rôle avec progression de personnage." },
    { name: "Open World", description: "Jeux proposant un monde ouvert à explorer." },
    { name: "FPS", description: "Jeux de tir à la première personne." },
    { name: "Survie", description: "Jeux où la survie est un élément central." },
    { name: "Plateforme", description: "Jeux basés sur les sauts et les déplacements." },
    { name: "Course", description: "Jeux de course automobile ou sportive." },
    { name: "Stratégie", description: "Jeux demandant réflexion et planification." },
    { name: "Sandbox", description: "Jeux laissant une grande liberté au joueur." }
];

async function seed() {
    // Nettoyage des tables
    await db.delete(GameTagTable);
    await db.delete(GameTable);
    await db.delete(TagTable);
    await db.delete(StudioTable);
    await db.delete(PublisherTable);

    // Insertion des studios
    const insertedStudios = await db
        .insert(StudioTable)
        .values(studios)
        .returning();

    // Insertion des éditeurs
    const insertedPublishers = await db
        .insert(PublisherTable)
        .values(publishers)
        .returning();

    // Insertion des tags
    const insertedTags = await db
        .insert(TagTable)
        .values(tags)
        .returning();

    // Récupération des IDs
    const studio = Object.fromEntries(
        insertedStudios.map(s => [s.name, s.studio_id])
    );

    const publisher = Object.fromEntries(
        insertedPublishers.map(p => [p.name, p.publisher_id])
    );

    const tag = Object.fromEntries(
        insertedTags.map(t => [t.name, t.tag_id])
    );

    // Jeux vidéo
    const games = [
        {
            title: "Elden Ring",
            release: new Date("2022-02-25"),
            studio: studio["FromSoftware"],
            publisher: publisher["Bandai Namco"],
            tags: ["Action", "RPG", "Open World"]
        },
        {
            title: "Dark Souls III",
            release: new Date("2016-03-24"),
            studio: studio["FromSoftware"],
            publisher: publisher["Bandai Namco"],
            tags: ["Action", "RPG"]
        },
        {
            title: "Bloodborne",
            release: new Date("2015-03-24"),
            studio: studio["FromSoftware"],
            publisher: publisher["Sony Interactive Entertainment"] || publisher["Bandai Namco"],
            tags: ["Action", "RPG", "Aventure"]
        },
        {
            title: "The Witcher 3: Wild Hunt",
            release: new Date("2015-05-19"),
            studio: studio["CD Projekt Red"],
            publisher: publisher["CD Projekt"],
            tags: ["RPG", "Aventure", "Open World"]
        },
        {
            title: "Cyberpunk 2077",
            release: new Date("2020-12-10"),
            studio: studio["CD Projekt Red"],
            publisher: publisher["CD Projekt"],
            tags: ["RPG", "Action", "Open World"]
        },
        {
            title: "The Legend of Zelda: Breath of the Wild",
            release: new Date("2017-03-03"),
            studio: studio["Nintendo EPD"],
            publisher: publisher["Nintendo"],
            tags: ["Aventure", "Action", "Open World"]
        },
        {
            title: "Super Mario Odyssey",
            release: new Date("2017-10-27"),
            studio: studio["Nintendo EPD"],
            publisher: publisher["Nintendo"],
            tags: ["Plateforme", "Aventure"]
        },
        {
            title: "The Legend of Zelda: Tears of the Kingdom",
            release: new Date("2023-05-12"),
            studio: studio["Nintendo EPD"],
            publisher: publisher["Nintendo"],
            tags: ["Aventure", "Action", "Open World"]
        },
        {
            title: "Grand Theft Auto V",
            release: new Date("2013-09-17"),
            studio: studio["Rockstar Games"],
            publisher: publisher["Take-Two Interactive"],
            tags: ["Action", "Open World", "Aventure"]
        },
        {
            title: "Red Dead Redemption 2",
            release: new Date("2018-10-26"),
            studio: studio["Rockstar Games"],
            publisher: publisher["Take-Two Interactive"],
            tags: ["Action", "Aventure", "Open World"]
        },
        {
            title: "Minecraft",
            release: new Date("2011-11-18"),
            studio: studio["Mojang Studios"],
            publisher: publisher["Xbox Game Studios"],
            tags: ["Survie", "Sandbox", "Aventure"]
        },
        {
            title: "Minecraft Dungeons",
            release: new Date("2020-05-26"),
            studio: studio["Mojang Studios"],
            publisher: publisher["Xbox Game Studios"],
            tags: ["Action", "Aventure", "RPG"]
        },
        {
            title: "Sekiro: Shadows Die Twice",
            release: new Date("2019-03-22"),
            studio: studio["FromSoftware"],
            publisher: publisher["Bandai Namco"],
            tags: ["Action", "Aventure"]
        },
        {
            title: "Super Mario 3D World",
            release: new Date("2013-11-21"),
            studio: studio["Nintendo EPD"],
            publisher: publisher["Nintendo"],
            tags: ["Plateforme", "Aventure"]
        },
        {
            title: "Grand Theft Auto IV",
            release: new Date("2008-04-29"),
            studio: studio["Rockstar Games"],
            publisher: publisher["Take-Two Interactive"],
            tags: ["Action", "Open World"]
        }
    ];

    // Insertion des jeux
    const insertedGames = await db
        .insert(GameTable)
        .values(
            games.map(game => ({
                title: game.title,
                release: game.release,
                studio: game.studio,
                publisher: game.publisher,
                tag_1: tag[game.tags[0]],
                tag_2: tag[game.tags[1]],
                tag_3: tag[game.tags[2]],
                tag_4: game.tags[3] ? tag[game.tags[3]] : null
            }))
        )
        .returning();

    // Insertion des relations jeu / tag
    const gameTags = [];

    insertedGames.forEach((insertedGame, index) => {
        games[index].tags.forEach(tagName => {
            gameTags.push({
                game_id: insertedGame.games_id,
                tag_id: tag[tagName]
            });
        });
    });

    await db.insert(GameTagTable).values(gameTags);

    // Une relance conserve le compte existant et son mot de passe.
    const email = "admin@steamlike.test";
    const password = randomBytes(18).toString("base64url");
    const [admin] = await db.insert(UserTable)
        .values({
            username: "Administrateur",
            email,
            password: await bcrypt.hash(password, 10),
            role: "admin",
        })
        .onConflictDoNothing({ target: UserTable.email })
        .returning({ id: UserTable.user_id });

    if (admin) {
        console.log("Compte admin de démonstration :", email);
        console.log("Mot de passe généré :", password);
    }


    console.log("Seed terminé !");
    console.log(`${insertedStudios.length} studios ajoutés.`);
    console.log(`${insertedPublishers.length} éditeurs ajoutés.`);
    console.log(`${insertedTags.length} tags ajoutés.`);
    console.log(`${insertedGames.length} jeux ajoutés.`);
    console.log(`${gameTags.length} relations jeu/tag ajoutées.`);
}

seed().catch(error => {
    console.error("Erreur lors du seed :", error);
    process.exit(1);
});
