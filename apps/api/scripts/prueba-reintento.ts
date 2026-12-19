import { createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import mongoose from "mongoose";
import { inicializarModelos } from "../src/models/index.js";
import { Invitacion } from "../src/models/invitacion.js";
import { Socio } from "../src/models/socio.js";
import { Usuario } from "../src/models/usuario.js";
import { reclamarInvitacion } from "../src/servicios/reclamarInvitacion.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error(
    "Define MONGODB_URI (BD de prueba en replica set). Ej: mongodb://127.0.0.1:27018/asociaciones_pruebas_rs?replicaSet=rs0",
  );
}
await mongoose.connect(uri);
await inicializarModelos();

const db = mongoose.connection.db;
if (!db) throw new Error("Sin conexión a BD");
if (!/prueba|test/i.test(mongoose.connection.name)) {
  throw new Error(`BD no de prueba: ${mongoose.connection.name}`);
}
await db.dropDatabase();

const password = randomBytes(24).toString("base64url");
const token = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");

const admin = await Usuario.create({
  email: `admin-${Date.now()}@ejemplo.com`,
  passwordHash: await argon2.hash(randomBytes(24).toString("base64url"), { type: argon2.argon2id }),
  rol: "admin",
  activo: true,
});
const socio = await Socio.create({ nombre: "Socio reintento", estado: "activo" });
const invitacion = await Invitacion.create({
  socioId: socio._id,
  tokenHash,
  emailDestino: null,
  estado: "pendiente",
  creadoPor: admin._id,
  expiraEn: new Date(Date.now() + 60 * 60 * 1000),
});

try {
  await db.admin().command({
    configureFailPoint: "failCommand",
    mode: { times: 1 },
    data: { failCommands: ["findAndModify"], errorCode: 112, closeConnection: false },
  });
  console.log("failpoint instalado: primer findAndModify falla con WriteConflict (112)");

  try {
    const resultado = await reclamarInvitacion({
      token,
      email: `reintento-${Date.now()}@ejemplo.com`,
      password,
      datosTutor: { nombre: "Tutor" },
    });
    console.log("resultado: OK", JSON.stringify(resultado));
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    const labels = "errorLabels" in (err as object) ? (err as { errorLabels?: string[] }).errorLabels : undefined;
    console.log("resultado: ERROR", detail, "labels=", labels);
  }

  const doc = await Invitacion.findById(invitacion._id).lean();
  console.log(`invitación: estado=${doc?.estado} vinculada=${Boolean(doc?.usuarioVinculadoId)}`);
} finally {
  try {
    await db.admin().command({ configureFailPoint: "failCommand", mode: "off" });
    console.log("failpoint desactivado");
  } catch {
    // El mongod temporal se apaga justo después.
  }
}

await db.dropDatabase();
await mongoose.disconnect();
