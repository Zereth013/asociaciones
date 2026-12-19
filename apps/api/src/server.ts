import { app } from "./app.js";
import { env } from "./config/env.js";
import { connectDb } from "./db.js";
import { inicializarModelos } from "./models/index.js";
import { inicializarLogin } from "./servicios/login.js";

const server = app.listen(env.PORT, () => {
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
    await inicializarModelos();
    // Genera el hash dummy (argon2id) usado para igualar tiempo cuando la cuenta no existe.
    await inicializarLogin();
  })
  .catch((err) => {
    console.error("Error conectando a MongoDB o inicializando modelos:", err);
    process.exit(1);
  });
