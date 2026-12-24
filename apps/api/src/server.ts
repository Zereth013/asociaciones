import express from "express";
import { app } from "./app.js";
import { env } from "./compartido/config/env.js";
import { connectDb } from "./compartido/db/db.js";
import { ErrorIndices } from "./compartido/db/indices.js";
import { inicializarModelos } from "./models/index.js";
import { inicializarLogin } from "./servicios/login.js";

// Hasta comprobar los índices, /api responde 503: sin ellos se podrían guardar
// duplicados. /health responde desde el principio.
let preparada = false;
const servidor = express();
servidor.use("/api", (_req, res, next) => {
  if (preparada) {
    next();
    return;
  }
  res.status(503).json({
    code: "SERVICIO_NO_DISPONIBLE",
    message: "El servicio se está preparando. Inténtalo en unos segundos.",
  });
});
servidor.use(app);

const server = servidor.listen(env.PORT, () => {
  console.log(`API escuchando en http://localhost:${env.PORT}`);
});

server.on("error", (err) => {
  console.error("No se pudo iniciar el servidor HTTP:", err);
  process.exit(1);
});

// La API arranca aunque MongoDB aun no este disponible; connectDb reintenta
// la conexion en segundo plano hasta conseguirlo.
connectDb()
  .then(async () => {
    // En producción no se toca la base: los índices se crean antes, a propósito.
    await inicializarModelos(env.NODE_ENV === "production" ? "exigir" : "crear");
    // Genera el hash dummy (argon2id) usado para igualar tiempo cuando la cuenta no existe.
    await inicializarLogin();
    preparada = true;
    console.log("API preparada");
  })
  .catch((err) => {
    if (err instanceof ErrorIndices) console.error(err.message);
    else console.error("Error conectando a MongoDB o inicializando modelos:", err);
    process.exit(1);
  });
