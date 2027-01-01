import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, beforeEach, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { AsignacionSeccion } from "../src/models/asignacionSeccion.js";
import { Seccion } from "../src/models/seccion.js";
import { Socio } from "../src/models/socio.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** `POST /api/socios/:id/seccion`: cierra la sección actual y abre la nueva, o no hace nada (D-39). */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const [manada, tropa, cerrada, escultas] = await Seccion.create([
  { nombre: "Manada", orden: 1 },
  { nombre: "Tropa", orden: 2 },
  { nombre: "Cerrada", orden: 3, activa: false },
  { nombre: "Escultas", orden: 4 },
]);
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

let id = "";
beforeEach(async () => {
  await Socio.deleteMany();
  await AsignacionSeccion.deleteMany();
  const lia = await Socio.create({ nombre: "Lía", apellidos: "Arce", estado: "activo", fechaAlta: "2026-09-15" });
  id = String(lia._id);
  await AsignacionSeccion.create({ socioId: lia._id, seccionId: manada._id, fechaInicio: "2026-09-15" });
});

const valido = { seccionId: String(tropa._id), fecha: "2027-01-01" };
const cambiar = (cuerpo: unknown, socioId = id, cabeceras: Record<string, string> = { cookie }) =>
  fetch(`${url}/socios/${socioId}/seccion`, {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify(cuerpo),
  });

async function comprobarRechazo(respuesta: Response, estado: number, codigo: string) {
  assert.equal(respuesta.status, estado);
  assert.equal(((await respuesta.json()) as { code: string }).code, codigo);
  const asignaciones = await AsignacionSeccion.find().lean();
  assert.equal(asignaciones.length, 1);
  assert.equal(String(asignaciones[0].seccionId), String(manada._id));
  assert.equal(asignaciones[0].fechaFin, null);
}

test("cierra la sección anterior y abre la nueva con la misma fecha", async () => {
  const respuesta = await cambiar(valido);

  assert.equal(respuesta.status, 200);
  assert.equal(((await respuesta.json()) as { socio: { _id: string } }).socio._id, id);
  const [anterior, nueva] = await AsignacionSeccion.find().sort({ fechaInicio: 1 }).lean();
  assert.equal(String(anterior.seccionId), String(manada._id));
  assert.equal(anterior.fechaFin?.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(String(nueva.seccionId), String(tropa._id));
  assert.equal(nueva.fechaInicio.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(nueva.fechaFin, null);
});

test("rechaza datos que faltan, no válidos o de más", async () => {
  for (const cambio of [{ fecha: undefined }, { fecha: "ayer" }, { seccionId: "no-es-un-id" }, { motivo: "x" }]) {
    await comprobarRechazo(await cambiar({ ...valido, ...cambio }), 400, "DATOS_INVALIDOS");
  }
});

test("rechaza la misma sección y una fecha anterior a la de entrada", async () => {
  for (const cambio of [{ seccionId: String(manada._id) }, { fecha: "2026-09-14" }]) {
    await comprobarRechazo(await cambiar({ ...valido, ...cambio }), 400, "CAMBIO_NO_VALIDO");
  }
});

test("si la sección no existe o está desactivada, conserva la anterior", async () => {
  for (const seccionId of ["000000000000000000000000", String(cerrada._id)]) {
    await comprobarRechazo(await cambiar({ ...valido, seccionId }), 404, "SECCION_NO_ENCONTRADA");
  }
});

test("si la persona no existe responde 404, y sin sesión 401", async () => {
  await comprobarRechazo(await cambiar(valido, "000000000000000000000000"), 404, "SOCIO_NO_ENCONTRADO");
  await comprobarRechazo(await cambiar(valido, id, {}), 401, "SESION_NO_VALIDA");
});

test("si la persona está de baja responde 409", async () => {
  await Socio.updateOne({ _id: id }, { $set: { estado: "baja" } });
  await comprobarRechazo(await cambiar(valido), 409, "SOCIO_NO_DISPONIBLE");
});

test("dos cambios a la vez dejan una sola sección abierta", async () => {
  const respuestas = await Promise.all([cambiar(valido), cambiar({ ...valido, seccionId: String(escultas._id) })]);

  assert.ok(respuestas.some((respuesta) => respuesta.status === 200));
  assert.equal(await AsignacionSeccion.countDocuments({ socioId: id, fechaFin: null }), 1);
});
