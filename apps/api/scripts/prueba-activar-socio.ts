import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Socio } from "../src/models/socio.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** `POST /api/socios/:id/activar`: termina el periodo de prueba. Solo sirve para quien está en prueba. */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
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

const activar = (id: string, cabeceras: Record<string, string> = { cookie }) =>
  fetch(`${url}/socios/${id}/activar`, { method: "POST", headers: cabeceras });

const crear = async (estado: "prueba" | "activo" | "baja") =>
  String((await Socio.create({ nombre: "Lía", apellidos: "Arce", estado, fechaAlta: "2026-09-15" }))._id);

test("quien está en prueba pasa a activo, y nadie más cambia", async () => {
  const id = await crear("prueba");
  const otra = await crear("prueba");
  const respuesta = await activar(id);

  assert.equal(respuesta.status, 200);
  assert.equal(((await respuesta.json()) as { socio: { estado: string } }).socio.estado, "activo");
  assert.equal((await Socio.findById(otra).orFail()).estado, "prueba");
});

test("no cambia a quien ya está activo ni a quien está de baja", async () => {
  for (const estado of ["activo", "baja"] as const) {
    const id = await crear(estado);
    const respuesta = await activar(id);

    assert.equal(respuesta.status, 409);
    assert.equal(((await respuesta.json()) as { code: string }).code, "SOCIO_NO_DISPONIBLE");
    assert.equal((await Socio.findById(id).orFail()).estado, estado);
  }
});

test("si la persona no existe responde 404, y sin sesión 401", async () => {
  for (const id of ["nuevo", "000000000000000000000000"]) {
    assert.equal((await activar(id)).status, 404);
  }
  const id = await crear("prueba");
  assert.equal((await activar(id, {})).status, 401);
  assert.equal((await Socio.findById(id).orFail()).estado, "prueba");
});
