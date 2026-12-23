import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, test } from "node:test";
import argon2 from "argon2";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { Invitacion } from "../src/models/invitacion.js";
import { Socio } from "../src/models/socio.js";
import { Usuario } from "../src/models/usuario.js";
import { reclamarInvitacion } from "../src/servicios/reclamarInvitacion.js";
import { AppError } from "../src/compartido/errores/index.js";
import mongoose from "mongoose";

/** El correo de quien reclama debe coincidir con `emailDestino` (D-38). */
await conectarBdPruebas();
await reiniciarBdPruebas();
after(desconectarBd);

const password = randomBytes(24).toString("base64url");
const admin = await Usuario.create({
  email: "admin@ejemplo.com",
  passwordHash: "hash-no-usado-por-este-test",
  rol: "admin",
  activo: true,
});

async function crearInvitacion(emailDestino: string | null) {
  const socio = await Socio.create({ nombre: "Socio invitado", estado: "activo" });
  const token = randomBytes(32).toString("base64url");
  const { _id } = await Invitacion.create({
    socioId: socio._id,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    emailDestino,
    estado: "pendiente",
    creadoPor: admin._id,
    expiraEn: new Date(Date.now() + 60 * 60 * 1000),
  });
  return { token, leer: () => Invitacion.findById(_id).orFail().lean() };
}

const reclamar = (token: string, email: string) =>
  reclamarInvitacion({ token, email, password, datosTutor: { nombre: "Tutor" } });

// El mismo error que un enlace caducado: no confirma que sirva para otra persona.
function esInvitacionNoValida(err: unknown): boolean {
  assert.ok(err instanceof AppError, "debe ser un AppError");
  assert.equal(err.code, "INVITACION_NO_VALIDA");
  assert.equal(err.httpStatus, 409);
  return true;
}

test("con otro correo no se reclama, no se crea la cuenta y cuenta como intento fallido", async () => {
  const invitacion = await crearInvitacion("destino@ejemplo.com");

  await assert.rejects(reclamar(invitacion.token, "otra-persona@ejemplo.com"), esInvitacionNoValida);

  const despues = await invitacion.leer();
  assert.equal(despues.estado, "pendiente");
  assert.equal(despues.intentosFallidos, 1);
  assert.equal(await Usuario.countDocuments({ email: "otra-persona@ejemplo.com" }), 0);
});

test("una cuenta existente no puede usar la invitación de otro correo, aunque acierte su contraseña", async () => {
  await Usuario.create({
    email: "ajena@ejemplo.com",
    passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
    rol: "familia",
    activo: true,
  });
  const invitacion = await crearInvitacion("destino@ejemplo.com");

  await assert.rejects(reclamar(invitacion.token, "ajena@ejemplo.com"), esInvitacionNoValida);

  assert.equal((await invitacion.leer()).estado, "pendiente");
});

test("al quinto correo equivocado la invitación se cancela, también para el correo correcto", async () => {
  const invitacion = await crearInvitacion("quinto@ejemplo.com");

  for (let intento = 1; intento <= 5; intento++) {
    await assert.rejects(reclamar(invitacion.token, `intento-${intento}@ejemplo.com`), esInvitacionNoValida);
  }

  assert.equal((await invitacion.leer()).estado, "cancelada");
  await assert.rejects(reclamar(invitacion.token, "quinto@ejemplo.com"), esInvitacionNoValida);
});

test("el correo de destino se compara sin distinguir mayúsculas", async () => {
  const invitacion = await crearInvitacion("Mayusculas@Ejemplo.com");

  const resultado = await reclamar(invitacion.token, "MAYUSCULAS@ejemplo.com");

  assert.equal(resultado.usuario.email, "mayusculas@ejemplo.com");
  assert.equal((await invitacion.leer()).estado, "usada");
});

test("una invitación sin correo de destino admite cualquiera", async () => {
  const invitacion = await crearInvitacion(null);

  await reclamar(invitacion.token, "cualquiera@ejemplo.com");

  assert.equal((await invitacion.leer()).estado, "usada");
});

test("rechaza la invitación si cambia el correo durante el proceso", async (t) => {
  const startSessionOriginal = mongoose.startSession.bind(mongoose);

  const invitacion = await crearInvitacion("antes@ejemplo.com");
  const { _id } = await invitacion.leer();

  t.mock.method(mongoose, "startSession", async () => {
    await Invitacion.updateOne({ _id }, { $set: { emailDestino: "despues@ejemplo.com" } });
    return startSessionOriginal();
  });

  await assert.rejects(reclamar(invitacion.token, "antes@ejemplo.com"), esInvitacionNoValida);

  // La rechaza la transacción: el filtro previo habría contado un intento.
  const despues = await invitacion.leer();
  assert.equal(despues.estado, "pendiente");
  assert.equal(despues.emailDestino, "despues@ejemplo.com");
  assert.equal(despues.intentosFallidos, 0);
  assert.equal(await Usuario.countDocuments({ email: "antes@ejemplo.com" }), 0);
});
