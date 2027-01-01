import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import argon2 from "argon2";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { AsignacionSeccion } from "../src/models/asignacionSeccion.js";
import { Seccion } from "../src/models/seccion.js";
import { Socio } from "../src/models/socio.js";
import { type Rol, Usuario } from "../src/models/usuario.js";
import { listarSocios } from "../src/modulos/socios/index.js";

/** `GET /api/socios`: el listado de asociados, de momento solo para administradores. */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const nacimiento = new Date("2015-05-01");
const [zoe, leo] = await Socio.create([
  { nombre: "Zoe", apellidos: "Prado", estado: "activo", fechaNacimiento: nacimiento },
  { nombre: "Leo", apellidos: "Arce", estado: "prueba" },
  { nombre: "Ana", apellidos: "Prado", estado: "activo", funcion: "scouter" },
  { nombre: "Max", apellidos: "Baja", estado: "baja" },
]);
const [castores, manada] = await Seccion.create([
  { nombre: "Castores", orden: 1 },
  { nombre: "Manada", orden: 2 },
]);
// Zoe ha cambiado de sección: solo cuenta la asignación abierta. Ana no tiene ninguna.
await AsignacionSeccion.create([
  { socioId: zoe._id, seccionId: castores._id, fechaInicio: new Date("2025-09-01"), fechaFin: new Date("2026-09-01") },
  { socioId: zoe._id, seccionId: manada._id, fechaInicio: new Date("2026-09-01") },
  { socioId: leo._id, seccionId: castores._id, fechaInicio: new Date("2026-09-01") },
]);

async function entrarComo(rol: Rol): Promise<string> {
  const cuenta = { email: `${rol}@ejemplo.com`, password: "contraseña-de-prueba" };
  await Usuario.create({ email: cuenta.email, passwordHash: await argon2.hash(cuenta.password), rol, activo: true });
  const respuesta = await fetch(`${url}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuenta),
  });
  assert.equal(respuesta.status, 200);
  const cookie = respuesta.headers.getSetCookie().find((c) => c.startsWith(`${SESION_COOKIE}=`));
  assert.ok(cookie);
  return cookie.split(";")[0];
}

test("un administrador ve a los asociados ordenados, con su sección actual y sin datos de más", async () => {
  const respuesta = await fetch(`${url}/socios`, { headers: { cookie: await entrarComo("admin") } });

  assert.equal(respuesta.status, 200);
  const { socios } = (await respuesta.json()) as { socios: { _id: string }[] };
  // La igualdad es exacta: si se escapara la fecha de nacimiento, fallaría.
  assert.deepStrictEqual(
    socios.map(({ _id, ...datos }) => {
      assert.ok(_id);
      return datos;
    }),
    [
      { nombre: "Leo", apellidos: "Arce", estado: "prueba", funcion: "educando", seccion: "Castores" },
      { nombre: "Max", apellidos: "Baja", estado: "baja", funcion: "educando", seccion: null },
      { nombre: "Ana", apellidos: "Prado", estado: "activo", funcion: "scouter", seccion: null },
      { nombre: "Zoe", apellidos: "Prado", estado: "activo", funcion: "educando", seccion: "Manada" },
    ],
  );
});

test("sin sesión responde 401", async () => {
  assert.equal((await fetch(`${url}/socios`)).status, 401);
});

test("quien no es administrador recibe 403", async () => {
  const respuesta = await fetch(`${url}/socios`, { headers: { cookie: await entrarComo("responsable") } });
  assert.equal(respuesta.status, 403);
});

test("ordena los apellidos en español, sin separar tildes ni minúsculas", async () => {
  await Socio.deleteMany({});
  await Socio.create(
    ["Zapata", "Álvarez", "casas", "Ñíguez", "Nuño", "Ortiz"].map((apellidos) => ({ nombre: "Eva", apellidos })),
  );
  const socios = await listarSocios();
  assert.deepStrictEqual(
    socios.map((socio) => socio.apellidos),
    ["Álvarez", "casas", "Nuño", "Ñíguez", "Ortiz", "Zapata"],
  );
});
