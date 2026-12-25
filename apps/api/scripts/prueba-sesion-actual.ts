import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Usuario } from "../src/models/usuario.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** `GET /api/auth/sesion`: la web pregunta quién ha entrado, por ejemplo al recargar la página. */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/auth`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const cuenta = await crearAdministrador("ana@ejemplo.com");

async function entrar(): Promise<string> {
  const respuesta = await fetch(`${url}/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuenta),
  });
  assert.equal(respuesta.status, 200);
  const cookie = respuesta.headers.getSetCookie().find((c) => c.startsWith(`${SESION_COOKIE}=`));
  assert.ok(cookie);
  return cookie.split(";")[0];
}

async function comprobarSinSesion(respuesta: Response): Promise<void> {
  assert.equal(respuesta.status, 401);
  assert.deepStrictEqual(await respuesta.json(), { code: "SESION_NO_VALIDA", message: "Sesión no válida" });
}

test("con la sesión abierta devuelve el usuario, y nada más", async () => {
  const respuesta = await fetch(`${url}/sesion`, { headers: { cookie: await entrar() } });

  assert.equal(respuesta.status, 200);
  const { _id } = await Usuario.findOne({ email: "ana@ejemplo.com" }).orFail().lean();
  // La igualdad es exacta: si se escapara el hash de la contraseña, fallaría.
  assert.deepStrictEqual(await respuesta.json(), {
    usuario: { _id: _id.toString(), email: "ana@ejemplo.com", rol: "admin" },
  });
});

test("sin cookie responde 401", async () => {
  await comprobarSinSesion(await fetch(`${url}/sesion`));
});

test("después de salir responde 401", async () => {
  const cookie = await entrar();
  await fetch(`${url}/logout`, { method: "POST", headers: { cookie } });

  await comprobarSinSesion(await fetch(`${url}/sesion`, { headers: { cookie } }));
});
