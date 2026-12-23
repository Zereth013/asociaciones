import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { Invitacion } from "../src/models/invitacion.js";
import { Socio } from "../src/models/socio.js";
import { Tutor } from "../src/models/tutor.js";
import { Usuario } from "../src/models/usuario.js";
import { reclamarInvitacion } from "../src/servicios/reclamarInvitacion.js";

const { db } = await conectarBdPruebas();
await reiniciarBdPruebas();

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

const email = `reintento-${Date.now()}@ejemplo.com`;

try {
  // `count` acumula las veces que se ha disparado el fallo en este servidor.
  const antes = await db.admin().command({
    configureFailPoint: "failCommand",
    mode: { times: 1 },
    data: { failCommands: ["findAndModify"], errorCode: 112, closeConnection: false },
  });

  const resultado = await reclamarInvitacion({ token, email, password, datosTutor: { nombre: "Tutor" } });

  const despues = await db.admin().command({ configureFailPoint: "failCommand", mode: "off" });
  assert.equal(despues.count - antes.count, 1, "el WriteConflict simulado debe haberse disparado una vez");

  assert.equal(resultado.anadidoAhora, true, "el reintento debe vincular al tutor");
  const doc = await Invitacion.findById(invitacion._id).lean();
  assert.equal(doc?.estado, "usada", "la invitación debe quedar usada");
  assert.equal(String(doc?.usuarioVinculadoId), String(resultado.usuario._id), "y vinculada a la cuenta creada");
  assert.equal(await Usuario.countDocuments({ email }), 1, "una sola cuenta");
  assert.equal(await Tutor.countDocuments({ usuarioId: resultado.usuario._id }), 1, "un solo tutor");
  const socioDespues = await Socio.findById(socio._id).lean();
  assert.deepStrictEqual(socioDespues?.tutores.map(String), [String(resultado.tutorId)], "vinculado una sola vez");

  console.log("OK: la transacción se reintenta tras un WriteConflict sin duplicar nada");
} finally {
  // El fallo es global del servidor: no debe quedar activo para otras pruebas.
  await db.admin().command({ configureFailPoint: "failCommand", mode: "off" });
  await desconectarBd();
}
