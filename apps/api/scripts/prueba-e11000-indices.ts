import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { Tutor } from "../src/models/tutor.js";
import { Usuario } from "../src/models/usuario.js";
import { clasificarErrorDuplicadoReclamo } from "../src/servicios/reclamarInvitacion.js";
import { AppError } from "../src/compartido/errores/index.js";

/**
 * Prueba de integración (BD real): verifica que el mapeo de E11000 distingue
 * por err.keyPattern (lo produce el driver/servidor Mongo real, no un mock).
 *
 * - E11000 en usuarios.email => CORREO_DUPLICADO (409, reintentable)
 * - E11000 en otro índice (p. ej. tutores.usuarioId) => ERROR_INTERNO (500)
 *   (no se enmascara como 409; señala hueco de lógica).
 */
await conectarBdPruebas();

function assert(condicion: boolean, mensaje: string): void {
  if (!condicion) throw new Error(`ASSERT: ${mensaje}`);
}

function esE11000(err: unknown): err is mongoose.mongo.MongoServerError {
  return err instanceof mongoose.mongo.MongoServerError && err.code === 11000;
}

async function capturarE11000(fn: () => Promise<unknown>): Promise<mongoose.mongo.MongoServerError> {
  try {
    await fn();
  } catch (err) {
    if (esE11000(err)) return err;
    throw err;
  }
  throw new Error("ASSERT: se esperaba un E11000 y la operación terminó bien");
}

try {
  await reiniciarBdPruebas();

  console.log("=== 1) E11000 por usuarios.email => CORREO_DUPLICADO (409) ===");
  const email = `dup-${randomBytes(4).toString("hex")}@ejemplo.com`;
  await Usuario.create({
    email,
    passwordHash: "hash-de-prueba",
    rol: "familia",
    activo: true,
  });
  const errEmail = await capturarE11000(() =>
    Usuario.create({ email, passwordHash: "hash-de-prueba", rol: "familia", activo: true }),
  );
  assert(
    Object.prototype.hasOwnProperty.call(errEmail.keyPattern ?? {}, "email"),
    "el E11000 debe venir del índice email",
  );
  const mapeadoEmail = clasificarErrorDuplicadoReclamo(errEmail);
  assert(mapeadoEmail instanceof AppError, "debe mapear a AppError");
  assert(mapeadoEmail.code === "CORREO_DUPLICADO", `código esperado CORREO_DUPLICADO, recibido ${mapeadoEmail.code}`);
  assert(mapeadoEmail.httpStatus === 409, `status esperado 409, recibido ${mapeadoEmail.httpStatus}`);
  console.log(
    `  keyPattern=${JSON.stringify(errEmail.keyPattern)} -> ${mapeadoEmail.code} (${mapeadoEmail.httpStatus})`,
  );

  console.log("=== 2) E11000 por tutores.usuarioId (otro índice) => ERROR_INTERNO (500), NO 409 ===");
  const usuario = await Usuario.create({
    email: `tutor-${randomBytes(4).toString("hex")}@ejemplo.com`,
    passwordHash: "hash-de-prueba",
    rol: "familia",
    activo: true,
  });
  await Tutor.create({ usuarioId: usuario._id, nombre: "Tutor Uno" });
  const errTutor = await capturarE11000(() => Tutor.create({ usuarioId: usuario._id, nombre: "Tutor Dos" }));
  assert(
    Object.prototype.hasOwnProperty.call(errTutor.keyPattern ?? {}, "usuarioId"),
    "el E11000 debe venir del índice usuarioId",
  );
  assert(!Object.prototype.hasOwnProperty.call(errTutor.keyPattern ?? {}, "email"), "no debe ser el índice de email");
  const mapeadoTutor = clasificarErrorDuplicadoReclamo(errTutor);
  assert(mapeadoTutor instanceof AppError, "debe mapear a AppError");
  assert(mapeadoTutor.code === "ERROR_INTERNO", `código esperado ERROR_INTERNO, recibido ${mapeadoTutor.code}`);
  assert(mapeadoTutor.httpStatus === 500, `status esperado 500, recibido ${mapeadoTutor.httpStatus}`);
  assert(mapeadoTutor.code !== "CORREO_DUPLICADO", "un choque de usuarioId NO debe clasificarse como CORREO_DUPLICADO");
  console.log(
    `  keyPattern=${JSON.stringify(errTutor.keyPattern)} -> ${mapeadoTutor.code} (${mapeadoTutor.httpStatus})`,
  );

  console.log("OK: el mapeo distingue por keyPattern (email => 409 reintentable; otro índice => 500).");
} catch (err) {
  const mensaje = err instanceof Error ? (err.stack ?? err.message) : String(err);
  console.error(`FALLO - mapeo E11000\n${mensaje}`);
  process.exitCode = 1;
} finally {
  try {
    await reiniciarBdPruebas();
  } catch (err) {
    console.error("Error limpiando BD de pruebas:", err);
    process.exitCode = 1;
  }
  try {
    await desconectarBd();
  } catch (err) {
    console.error("Error desconectando BD:", err);
    process.exitCode = 1;
  }
}
