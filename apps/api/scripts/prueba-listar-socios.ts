import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import argon2 from "argon2";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Socio } from "../src/models/socio.js";
import { type Rol, Usuario } from "../src/models/usuario.js";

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
await Socio.create([
  { nombre: "Zoe", apellidos: "Prado", estado: "activo", fechaNacimiento: nacimiento },
  { nombre: "Leo", apellidos: "Arce", estado: "prueba" },
  { nombre: "Ana", apellidos: "Prado", estado: "activo", funcion: "scouter" },
  { nombre: "Max", apellidos: "Baja", estado: "baja" },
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

test("un administrador ve a los asociados ordenados, sin las bajas y sin datos de más", async () => {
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
      { nombre: "Leo", apellidos: "Arce", estado: "prueba", funcion: "educando" },
      { nombre: "Ana", apellidos: "Prado", estado: "activo", funcion: "scouter" },
      { nombre: "Zoe", apellidos: "Prado", estado: "activo", funcion: "educando" },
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
