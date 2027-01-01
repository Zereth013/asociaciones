import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { AsignacionSeccion } from "../src/models/asignacionSeccion.js";
import { Seccion } from "../src/models/seccion.js";
import { Socio } from "../src/models/socio.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** `POST /api/socios`: el alta crea a la persona y abre su sección, o no hace nada (D-39, D-40). */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const [manada, cerrada] = await Seccion.create([
  { nombre: "Manada", orden: 1 },
  { nombre: "Cerrada", orden: 2, activa: false },
]);
const valido = {
  nombre: " Lía ",
  apellidos: "Arce",
  funcion: "educando",
  fechaAlta: "2027-01-01",
  seccionId: String(manada._id),
};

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

const alta = (cuerpo: unknown, cabeceras: Record<string, string> = { cookie }) =>
  fetch(`${url}/socios`, {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify(cuerpo),
  });

async function comprobarRechazo(respuesta: Response, estado: number, codigo: string) {
  assert.equal(respuesta.status, estado);
  assert.equal(((await respuesta.json()) as { code: string }).code, codigo);
  assert.equal(await Socio.countDocuments(), 0);
  assert.equal(await AsignacionSeccion.countDocuments(), 0);
}

test("rechaza datos que faltan, no válidos o que no se pueden elegir, sin crear nada", async () => {
  for (const cambio of [
    { apellidos: undefined },
    { nombre: "  " },
    { funcion: "jefe" },
    { fechaAlta: "ayer" },
    { seccionId: "no-es-un-id" },
    { seccionId: undefined },
    { usuarioId: String(manada._id) },
  ]) {
    await comprobarRechazo(await alta({ ...valido, ...cambio }), 400, "DATOS_INVALIDOS");
  }
});

test("si la sección no existe o está desactivada, no crea a la persona", async () => {
  for (const seccionId of ["000000000000000000000000", String(cerrada._id)]) {
    await comprobarRechazo(await alta({ ...valido, seccionId }), 404, "SECCION_NO_ENCONTRADA");
  }
});

test("sin sesión responde 401", async () => {
  await comprobarRechazo(await alta(valido, {}), 401, "SESION_NO_VALIDA");
});

test("crea a la persona en prueba y abre su sección desde la fecha de alta", async () => {
  const respuesta = await alta(valido);

  assert.equal(respuesta.status, 201);
  const { socio } = (await respuesta.json()) as { socio: Record<string, unknown> };
  assert.deepStrictEqual([socio.nombre, socio.apellidos, socio.estado], ["Lía", "Arce", "prueba"]);
  const asignaciones = await AsignacionSeccion.find().lean();
  assert.equal(asignaciones.length, 1);
  assert.equal(String(asignaciones[0].socioId), socio._id);
  assert.equal(String(asignaciones[0].seccionId), valido.seccionId);
  assert.equal(asignaciones[0].fechaInicio.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(asignaciones[0].fechaFin, null);
});
