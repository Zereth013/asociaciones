import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Socio } from "../src/models/socio.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** `PATCH /api/socios/:id`: modificar la ficha, de momento solo para administradores. */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const ana = await Socio.create({ nombre: "Ana", apellidos: "Prado", estado: "activo" });
const id = ana._id.toString();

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

const modificar = (idSocio: string, cambios: unknown, cabeceras: Record<string, string> = { cookie }) =>
  fetch(`${url}/socios/${idSocio}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify(cambios),
  });

async function comprobarError(respuesta: Response, estado: number, codigo: string) {
  assert.equal(respuesta.status, estado);
  assert.equal(((await respuesta.json()) as { code: string }).code, codigo);
}

test("guarda los cambios, sin tocar lo demás, y devuelve la ficha", async () => {
  const respuesta = await modificar(id, { nombre: "  Anabel ", funcion: "scouter" });

  assert.equal(respuesta.status, 200);
  const { socio } = (await respuesta.json()) as { socio: Record<string, unknown> };
  assert.deepStrictEqual([socio.nombre, socio.apellidos, socio.funcion], ["Anabel", "Prado", "scouter"]);
  const guardado = await Socio.findById(id).orFail().lean();
  assert.deepStrictEqual([guardado.nombre, guardado.apellidos, guardado.funcion], ["Anabel", "Prado", "scouter"]);
});

test("rechaza datos no válidos y campos que no se pueden tocar aquí", async () => {
  const antes = await Socio.findById(id).orFail().lean();
  // El estado no se cambia desde la ficha: una baja también tiene que cerrar la sección.
  for (const cambios of [
    {},
    { nombre: "   " },
    { funcion: "jefe" },
    { estado: "baja" },
    { nombre: "Eva", usuarioId: id },
  ]) {
    await comprobarError(await modificar(id, cambios), 400, "DATOS_INVALIDOS");
  }
  assert.deepStrictEqual(await Socio.findById(id).orFail().lean(), antes);
});

test("si no existe responde 404, y sin sesión, 401", async () => {
  await comprobarError(await modificar("000000000000000000000000", { nombre: "Eva" }), 404, "SOCIO_NO_ENCONTRADO");
  await comprobarError(await modificar("no-es-un-id", { nombre: "Eva" }), 404, "SOCIO_NO_ENCONTRADO");
  await comprobarError(await modificar(id, { nombre: "Eva" }, {}), 401, "SESION_NO_VALIDA");
});
