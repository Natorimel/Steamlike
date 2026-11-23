// AJOUT : utilisé par path.join() pour localiser les vues et les partials Handlebars.
const path = require("node:path");
// ----
const express = require("express");
const bodyParser = require("body-parser");
const db = require("./db");
const { GameTable } = require("./db/schema");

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
    const games = await db.select().from(GameTable);    // RENAME : tasks --> games
    res.render("home", { games });;
});

app.post("/game", async (req, res) => {
    const { title } = req.body;
    try {
        await db.insert(StudioTable).values({ title }); // Ici on ne stock pas le retour de la requête, mais on attend quand même son exécution
        res.status(201).redirect("/tasks"); // On redirige vers la page des tâches
    } catch (error) {
        console.error(error);
        res.status(400).json({ error: "Task creation failed" });
    }
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});