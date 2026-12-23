import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { Invitacion } from "../src/models/invitacion.js";
import { Socio } from "../src/models/socio.js";
import { Usuario } from "../src/models/usuario.js";
import { reclamarInvitacion } from "../src/servicios/reclamarInvitacion.js";
import { AppError } from "../src/compartido/errores/index.js";

// La preparación queda fuera del test: si falla, debe fallar el conjunto aunque el test sea `todo`.
await conectarBdPruebas();
await reiniciarBdPruebas();
after(desconectarBd);

const admin = await Usuario.create({
  email: "admin@ejemplo.com",
  passwordHash: "hash-no-usado-por-este-test",
  rol: "admin",
  activo: true,
});
const socio = await Socio.create({ nombre: "Socio invitado", estado: "activo" });
const token = randomBytes(32).toString("base64url");
const invitacion = await Invitacion.create({
  socioId: socio._id,
  tokenHash: createHash("sha256").update(token).digest("hex"),
  emailDestino: "destino@ejemplo.com",
  estado: "pendiente",
  creadoPor: admin._id,
  expiraEn: new Date(Date.now() + 60 * 60 * 1000),
});

test(
  "no se puede reclamar una invitación con un correo distinto al de destino",
  { todo: "F2: el código todavía no compara emailDestino" },
  async () => {
    // En F2, fijar aquí el código de error que se decida.
    await assert.rejects(
      reclamarInvitacion({
        token,
        email: "otra-persona@ejemplo.com",
        password: randomBytes(24).toString("base64url"),
        datosTutor: { nombre: "Tutor" },
      }),
      AppError,
    );
    assert.equal((await Invitacion.findById(invitacion._id).lean())?.estado, "pendiente");
    assert.equal(await Usuario.countDocuments({ email: "otra-persona@ejemplo.com" }), 0);
  },
);
