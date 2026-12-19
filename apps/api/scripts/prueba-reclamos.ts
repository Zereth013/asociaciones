import { createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import mongoose from "mongoose";
import { inicializarModelos } from "../src/models/index.js";
import { Invitacion } from "../src/models/invitacion.js";
import { Socio } from "../src/models/socio.js";
import { Usuario } from "../src/models/usuario.js";
import { AppError, reclamarInvitacion } from "../src/servicios/reclamarInvitacion.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error("Define MONGODB_URI (BD de prueba). Ej: mongodb://127.0.0.1:27017/asociaciones_pruebas?retryWrites=false");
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
const passwordIncorrecta = randomBytes(24).toString("base64url");
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const nuevoToken = () => randomBytes(32).toString("base64url");
const codigo = (err: unknown) => (err instanceof AppError ? err.code : String(err));
const detalle = (err: unknown) => (err instanceof AppError ? `${err.code} (${err.httpStatus})` : String(err));

function assert(condicion: boolean, mensaje: string): void {
  if (!condicion) throw new Error(`ASSERT: ${mensaje}`);
}

const admin = await Usuario.create({
  email: `admin-${Date.now()}@ejemplo.com`,
  passwordHash: await argon2.hash(randomBytes(24).toString("base64url"), { type: argon2.argon2id }),
  rol: "admin",
  activo: true,
});

async function crearInvitacion(emailDestino: string | null) {
  const socio = await Socio.create({ nombre: `Socio ${randomBytes(2).toString("hex")}`, estado: "activo" });
  const token = nuevoToken();
  await Invitacion.create({
    socioId: socio._id,
    tokenHash: tokenHash(token),
    emailDestino,
    estado: "pendiente",
    creadoPor: admin._id,
    expiraEn: new Date(Date.now() + 60 * 60 * 1000),
  });
  return token;
}

console.log("=== 1) Cinco contraseñas incorrectas secuenciales ===");
const tutorEmail = `tutor-${Date.now()}@ejemplo.com`;
await Usuario.create({
  email: tutorEmail,
  passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
  rol: "familia",
  activo: true,
});
const tokenIntentos = await crearInvitacion(tutorEmail);
const invitacionIntentos = await Invitacion.findOne({ tokenHash: tokenHash(tokenIntentos) });

for (let intento = 1; intento <= 5; intento++) {
  try {
    await reclamarInvitacion({
      token: tokenIntentos,
      email: tutorEmail,
      password: passwordIncorrecta,
      datosTutor: { nombre: "Tutor" },
    });
    console.log(`intento ${intento}: OK (inesperado)`);
  } catch (err) {
    console.log(`intento ${intento}: ${detalle(err)}`);
    assert(codigo(err) === "CREDENCIALES_NO_VALIDAS", `intento ${intento} debe ser CREDENCIALES_NO_VALIDAS`);
  }
  const doc = await Invitacion.findById(invitacionIntentos!._id).lean();
  console.log(`  estado=${doc?.estado} intentosFallidos=${doc?.intentosFallidos}`);
  assert(doc?.intentosFallidos === intento, `contador secuencial debe ser ${intento}`);
  assert(doc?.estado === (intento < 5 ? "pendiente" : "cancelada"), `estado inesperado en intento ${intento}`);
}

try {
  await reclamarInvitacion({
    token: tokenIntentos,
    email: tutorEmail,
    password,
    datosTutor: { nombre: "Tutor" },
  });
  console.log("reintento con contraseña correcta: OK (inesperado)");
  assert(false, "la invitación cancelada no debe reclamarse");
} catch (err) {
  console.log(`reintento con contraseña correcta: ${detalle(err)}`);
  assert(codigo(err) === "INVITACION_NO_VALIDA", "tras cancelar debe responder INVITACION_NO_VALIDA");
}

console.log("=== 1b) Cinco contraseñas incorrectas en paralelo ===");
await db.dropDatabase();
const tutorParEmail = `tutor-par-${Date.now()}@ejemplo.com`;
await Usuario.create({
  email: tutorParEmail,
  passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
  rol: "familia",
  activo: true,
});
const tokenPar = await crearInvitacion(tutorParEmail);
const invitacionPar = await Invitacion.findOne({ tokenHash: tokenHash(tokenPar) });

const respuestasPar = await Promise.allSettled(
  Array.from({ length: 5 }, () =>
    reclamarInvitacion({
      token: tokenPar,
      email: tutorParEmail,
      password: passwordIncorrecta,
      datosTutor: { nombre: "Tutor" },
    }),
  ),
);
const codigosPar = respuestasPar.map((r) => (r.status === "fulfilled" ? "OK" : codigo(r.reason)));
codigosPar.forEach((c, i) => console.log(`  fallo ${i + 1}: ${c}`));
const docPar = await Invitacion.findById(invitacionPar!._id).lean();
console.log(`  estado=${docPar?.estado} intentosFallidos=${docPar?.intentosFallidos}`);
assert(
  codigosPar.filter((c) => c === "CREDENCIALES_NO_VALIDAS").length === 5,
  "los 5 fallos concurrentes deben devolver CREDENCIALES_NO_VALIDAS",
);
assert(docPar?.intentosFallidos === 5, "el contador concurrente debe quedar exactamente en 5");
assert(docPar?.estado === "cancelada", "tras 5 fallos concurrentes la invitación debe quedar cancelada");

if (process.env.SOLO_CONTADOR === "1") {
  console.log("Omitiendo pruebas con transacciones (1c y 2): MongoDB standalone no admite transacciones");
  console.log("OK: aserciones de contador (1 y 1b) pasaron");
  await db.dropDatabase();
  await mongoose.disconnect();
  process.exit(0);
}

console.log("=== 1c) Un acierto concurrente con cuatro fallos ===");
await db.dropDatabase();
const tutorMixEmail = `tutor-mix-${Date.now()}@ejemplo.com`;
await Usuario.create({
  email: tutorMixEmail,
  passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
  rol: "familia",
  activo: true,
});
const tokenMix = await crearInvitacion(tutorMixEmail);
const invitacionMix = await Invitacion.findOne({ tokenHash: tokenHash(tokenMix) });

const respuestasMix = await Promise.allSettled([
  reclamarInvitacion({ token: tokenMix, email: tutorMixEmail, password, datosTutor: { nombre: "Tutor" } }),
  reclamarInvitacion({ token: tokenMix, email: tutorMixEmail, password: passwordIncorrecta, datosTutor: { nombre: "Tutor" } }),
  reclamarInvitacion({ token: tokenMix, email: tutorMixEmail, password: passwordIncorrecta, datosTutor: { nombre: "Tutor" } }),
  reclamarInvitacion({ token: tokenMix, email: tutorMixEmail, password: passwordIncorrecta, datosTutor: { nombre: "Tutor" } }),
  reclamarInvitacion({ token: tokenMix, email: tutorMixEmail, password: passwordIncorrecta, datosTutor: { nombre: "Tutor" } }),
]);
const codigosMix = respuestasMix.map((r) => (r.status === "fulfilled" ? "OK" : codigo(r.reason)));
codigosMix.forEach((c, i) => console.log(`  intento ${i + 1}: ${c}`));
const docMix = await Invitacion.findById(invitacionMix!._id).lean();
console.log(`  estado=${docMix?.estado} intentosFallidos=${docMix?.intentosFallidos}`);

// Ambos resultados son válidos según quién gane la carrera:
// - la correcta gana antes del 5.º fallo => usada
// - el 5.º fallo gana antes => cancelada
assert(
  docMix?.estado === "usada" || docMix?.estado === "cancelada",
  "el estado final debe ser usada o cancelada",
);
assert(
  !((docMix?.intentosFallidos ?? 0) >= 5 && docMix?.estado === "pendiente"),
  "nunca debe quedar pendiente con 5 o más fallos",
);
const oks = codigosMix.filter((c) => c === "OK").length;
const cred = codigosMix.filter((c) => c === "CREDENCIALES_NO_VALIDAS").length;
const inval = codigosMix.filter((c) => c === "INVITACION_NO_VALIDA").length;
console.log(`  resumen: OK=${oks} CREDENCIALES_NO_VALIDAS=${cred} INVITACION_NO_VALIDA=${inval}`);
assert(oks <= 1, "como mucho un reclamo correcto puede tener éxito");
assert(cred + inval + oks === 5, "todas las respuestas deben estar clasificadas");

// (el gate SOLO_CONTADOR está antes de 1c)

console.log("=== 2) Dos invitaciones, mismo correo nuevo, en paralelo ===");
await db.dropDatabase();
const emailNuevo = `nuevo-${Date.now()}@ejemplo.com`;
const tokenA = await crearInvitacion(emailNuevo);
const tokenB = await crearInvitacion(emailNuevo);

const resultados = await Promise.allSettled([
  reclamarInvitacion({ token: tokenA, email: emailNuevo, password, datosTutor: { nombre: "Tutor" } }),
  reclamarInvitacion({ token: tokenB, email: emailNuevo, password, datosTutor: { nombre: "Tutor" } }),
]);

const tokens = [tokenA, tokenB];
const codigos = resultados.map((r) => (r.status === "fulfilled" ? "OK" : codigo(r.reason)));
codigos.forEach((c, i) => console.log(`invitación ${i === 0 ? "A" : "B"}: ${c}`));

for (const [i, token] of tokens.entries()) {
  const doc = await Invitacion.findOne({ tokenHash: tokenHash(token) }).lean();
  console.log(`  invitación ${i === 0 ? "A" : "B"} después: estado=${doc?.estado} vinculada=${Boolean(doc?.usuarioVinculadoId)}`);
}

// Comportamiento esperado (MVP): la transacción perdedora se revierte y el
// cliente reintenta. No lo hace el servidor por su cuenta.
assert(codigos.filter((c) => c === "OK").length === 1, "exactamente una invitación debe completarse");
assert(
  codigos.filter((c) => c === "CORREO_DUPLICADO" || c === "CONFLICTO_RECLAMO").length === 1,
  "la otra debe devolver un conflicto reintentable (CORREO_DUPLICADO o CONFLICTO_RECLAMO),",
);

const perdedor = codigos.findIndex((c) => c === "CORREO_DUPLICADO" || c === "CONFLICTO_RECLAMO");
const ganador = codigos.findIndex((c) => c === "OK");
const docGanador = await Invitacion.findOne({ tokenHash: tokenHash(tokens[ganador]) }).lean();
const docPerdedor = await Invitacion.findOne({ tokenHash: tokenHash(tokens[perdedor]) }).lean();
assert(docGanador?.estado === "usada" && Boolean(docGanador.usuarioVinculadoId), "la ganadora debe quedar usada y vinculada");
assert(docPerdedor?.estado === "pendiente" && !docPerdedor.usuarioVinculadoId, "la perdedora debe volver a pendiente sin vincular");

const reintento = await reclamarInvitacion({
  token: tokens[perdedor],
  email: emailNuevo,
  password,
  datosTutor: { nombre: "Tutor" },
});
console.log(`reintento de ${perdedor === 0 ? "A" : "B"}: OK`, JSON.stringify(reintento));
assert(reintento.anadidoAhora === true, "el reintento debe vincular el segundo socio");

const docPerdedorTras = await Invitacion.findOne({ tokenHash: tokenHash(tokens[perdedor]) }).lean();
assert(docPerdedorTras?.estado === "usada", "tras el reintento la invitación perdedora debe quedar usada");

console.log("OK: todas las aserciones pasaron");

await db.dropDatabase();
await mongoose.disconnect();
