const { sql } = require("drizzle-orm");
const { sqliteTable, integer, text, primaryKey } = require("drizzle-orm/sqlite-core");

const GameTable = sqliteTable("games", {
    games_id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    release: integer("release", { mode: "timestamp" })
        .notNull()
        .default(sql`(unixepoch())`),
    studio: integer("studio_id").references(() => StudioTable.studio_id),
    publisher: integer("publisher_id").references(() => PublisherTable.publisher_id),
    tag_1: integer("tag_id").references(() => TagTable.tag_id),
    tag_2: integer("tag_id").references(() => TagTable.tag_id),
    tag_3: integer("tag_id").references(() => TagTable.tag_id),
    tag_4: integer("tag_id").references(() => TagTable.tag_id)
});

const StudioTable = sqliteTable("studio", {
    studio_id: integer("id").primaryKey({autoIncrement: true}),
    name: text("name").notNull(),
    description: text("description").notNull(),
    country: text("country")
});

const PublisherTable = sqliteTable("publisher", {
    publisher_id: integer("id").primaryKey({autoIncrement: true}),
    name: text("name").notNull(),
    description: text("description").notNull(),
    country: text("country")
});

const TagTable = sqliteTable("tag", {
    tag_id: integer("id").primaryKey({autoIncrement: true}),
    name: text("name").notNull(),
    description: text("description").notNull(),
});

const GameTagTable = sqliteTable("game_tag", {
    game_id: integer("game_id").references(() => GameTable.games_id).notNull(),
    tag_id: integer("tag_id").references(() => TagTable.tag_id).notNull(),
});

const UserTable = sqliteTable("users", {
    user_id: integer("id").primaryKey({ autoIncrement: true }),
    username: text("username").notNull(),
    email: text("email").notNull().unique(),
    password: text("password").notNull(), // Empreinte du mot de passe calculée avec bcrypt.
    publisher: integer("publisher_id").references(() => PublisherTable.publisher_id),
    role: text("role").notNull().default("user"),
});
// Une ligne par jeu enregistré dans la liste d’un utilisateur.
const UserGameTable = sqliteTable("user_game", {
    userId: integer("user_id").notNull().references(() => UserTable.user_id, { onDelete: "cascade" }),
    gameId: integer("game_id").notNull().references(() => GameTable.games_id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.userId, table.gameId] })]);

module.exports = { GameTable, StudioTable, PublisherTable, TagTable, GameTagTable, UserTable, UserGameTable };
