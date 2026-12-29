import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Socio } from "../src/models/socio.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** `GET /api/socios/:id`: la ficha de un asociado, de momento solo para administradores. */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const ana = await Socio.create({
  nombre: "Ana",
  apellidos: "Prado",
  estado: "activo",
  fechaAlta: new Date("2026-09-15"),
});

const acceso = await fetch(`${url}/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(await crearAdministrador("admin@ejemplo.com")),
});
const cookie = acceso.headers
  .getSetCookie()
  .find((c) => c.startsWith(`${SESION_COOKIE}=`))
  ?.split(";")[0];
assert.ok(cookie);

const pedir = (id: string) => fetch(`${url}/socios/${id}`, { headers: { cookie } });

test("devuelve los datos de la persona pedida, y nada más", async () => {
  const respuesta = await pedir(ana._id.toString());

  assert.equal(respuesta.status, 200);
  assert.deepStrictEqual(await respuesta.json(), {
    socio: {
      _id: ana._id.toString(),
      nombre: "Ana",
      apellidos: "Prado",
      funcion: "educando",
      estado: "activo",
      fechaAlta: "2026-09-15T00:00:00.000Z",
    },
  });
});

test("si no existe, o el identificador no es válido, responde 404", async () => {
  for (const id of ["000000000000000000000000", "no-es-un-id"]) {
    const respuesta = await pedir(id);
    assert.equal(respuesta.status, 404);
    assert.equal(((await respuesta.json()) as { code: string }).code, "SOCIO_NO_ENCONTRADO");
  }
});

test("sin sesión responde 401", async () => {
  assert.equal((await fetch(`${url}/socios/${ana._id.toString()}`)).status, 401);
});
