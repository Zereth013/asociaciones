import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Invitacion } from "../src/models/invitacion.js";
import { Socio } from "../src/models/socio.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** POST /api/socios/:id/invitaciones: el enlace con el que una familia crea su cuenta (D-02, D-24, D-38). */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const enviar = (ruta: string, cuerpo: unknown, cookie = "") =>
  fetch(`${url}${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(cuerpo),
  });

async function entrar(cuenta: { email: string; password: string }) {
  const respuesta = await enviar("/auth/login", cuenta);
  const cookie = respuesta.headers
    .getSetCookie()
    .find((c) => c.startsWith(`${SESION_COOKIE}=`))
    ?.split(";")[0];
  assert.ok(cookie);
  return cookie;
}

const admin = await entrar(await crearAdministrador("admin@ejemplo.com"));
const leo = await Socio.create({ nombre: "Leo", apellidos: "Gil", estado: "activo" });
const invitar = (id: unknown, cuerpo: unknown, cookie = admin) =>
  enviar(`/socios/${String(id)}/invitaciones`, cuerpo, cookie);

interface Respuesta {
  invitacion: { email: string; token: string; expiraEn: string };
}

test("crea la invitación, caduca a los siete días y solo guarda el hash del token", async () => {
  const respuesta = await invitar(leo._id, { email: " Familia@Ejemplo.com " });
  assert.equal(respuesta.status, 201);
  const { invitacion } = (await respuesta.json()) as Respuesta;
  assert.equal(invitacion.email, "familia@ejemplo.com");

  const guardada = await Invitacion.findOne({ socioId: leo._id }).orFail().lean();
  assert.equal(guardada.tokenHash, createHash("sha256").update(invitacion.token).digest("hex"));
  assert.ok(!JSON.stringify(guardada).includes(invitacion.token));
  assert.equal(guardada.estado, "pendiente");
  assert.ok(guardada.creadoPor);
  const dias = (new Date(invitacion.expiraEn).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
  assert.ok(dias > 6.9 && dias <= 7);
});

test("con ese token la familia crea su cuenta, queda vinculada y puede entrar", async () => {
  const { invitacion } = (await (await invitar(leo._id, { email: "ada@ejemplo.com" })).json()) as Respuesta;
  const cuenta = { email: "ada@ejemplo.com", password: "clave-inventada" };
  const reclamo = { token: invitacion.token, ...cuenta, datosTutor: { nombre: "Ada" } };

  assert.equal((await enviar("/invitaciones/reclamar", reclamo)).status, 200);
  assert.equal((await Socio.findById(leo._id).orFail().lean()).tutores.length, 1);

  // Una familia no puede invitar a nadie, y el enlace no sirve dos veces.
  assert.equal((await invitar(leo._id, { email: "otra@ejemplo.com" }, await entrar(cuenta))).status, 403);
  assert.equal((await enviar("/invitaciones/reclamar", reclamo)).status, 409);
});

test("rechaza correos no válidos, scouters, bajas, fichas que no existen y a quien no ha entrado", async () => {
  const antes = await Invitacion.countDocuments();
  const scouter = await Socio.create({ nombre: "Eva", funcion: "scouter", estado: "activo" });
  const baja = await Socio.create({ nombre: "Max", estado: "baja" });
  const bueno = { email: "nueva@ejemplo.com" };

  for (const cuerpo of [{}, { email: "sin-arroba" }, { ...bueno, rol: "admin" }]) {
    assert.equal((await invitar(leo._id, cuerpo)).status, 400);
  }
  for (const socio of [scouter, baja]) assert.equal((await invitar(socio._id, bueno)).status, 409);
  assert.equal((await invitar("no-existe", bueno)).status, 404);
  assert.equal((await invitar(leo._id, bueno, "")).status, 401);
  assert.equal(await Invitacion.countDocuments(), antes);
});
