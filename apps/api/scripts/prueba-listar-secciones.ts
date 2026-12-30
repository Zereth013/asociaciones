import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import argon2 from "argon2";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Seccion } from "../src/models/seccion.js";
import { type Rol, Usuario } from "../src/models/usuario.js";

/** `GET /api/secciones`: las secciones activas, de momento solo para administradores. */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

// Se crean desordenadas a propósito: el orden lo marca `orden`, no la creación.
await Seccion.create([
  { nombre: "Manada", orden: 2 },
  { nombre: "Castores", orden: 1, descripcion: "No debe salir en la lista" },
  { nombre: "Antigua", orden: 3, activa: false },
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

test("un administrador ve las secciones activas, en su orden y sin datos de más", async () => {
  const respuesta = await fetch(`${url}/secciones`, { headers: { cookie: await entrarComo("admin") } });

  assert.equal(respuesta.status, 200);
  const { secciones } = (await respuesta.json()) as { secciones: { _id: string }[] };
  assert.deepStrictEqual(
    secciones.map(({ _id, ...datos }) => {
      assert.ok(_id);
      return datos;
    }),
    [{ nombre: "Castores" }, { nombre: "Manada" }],
  );
});

test("sin sesión responde 401 y sin ser administrador, 403", async () => {
  assert.equal((await fetch(`${url}/secciones`)).status, 401);
  const respuesta = await fetch(`${url}/secciones`, { headers: { cookie: await entrarComo("responsable") } });
  assert.equal(respuesta.status, 403);
});
