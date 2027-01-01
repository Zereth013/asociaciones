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

/** `POST /api/socios/:id/baja`: cambia el estado y cierra la sección, o no hace nada (D-39). */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const manada = await Seccion.create({ nombre: "Manada", orden: 1 });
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
  const [lia, otra] = await Socio.create([
    { nombre: "Lía", apellidos: "Arce", estado: "activo", fechaAlta: "2026-09-15" },
    { nombre: "Noa", apellidos: "Gil", estado: "activo", fechaAlta: "2026-09-15" },
  ]);
  id = String(lia._id);
  await AsignacionSeccion.create([
    { socioId: lia._id, seccionId: manada._id, fechaInicio: "2026-09-15" },
    { socioId: otra._id, seccionId: manada._id, fechaInicio: "2026-09-15" },
  ]);
});

const baja = (cuerpo: unknown, socioId = id, cabeceras: Record<string, string> = { cookie }) =>
  fetch(`${url}/socios/${socioId}/baja`, {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify(cuerpo),
  });

async function comprobarRechazo(respuesta: Response, estado: number, codigo: string) {
  assert.equal(respuesta.status, estado);
  assert.equal(((await respuesta.json()) as { code: string }).code, codigo);
  assert.equal(await Socio.countDocuments({ estado: "baja" }), 0);
  assert.equal(await AsignacionSeccion.countDocuments({ fechaFin: null }), 2);
}

test("da de baja y cierra solo la sección de esa persona", async () => {
  const respuesta = await baja({ fechaBaja: "2027-01-01" });

  assert.equal(respuesta.status, 200);
  assert.equal(((await respuesta.json()) as { socio: { estado: string } }).socio.estado, "baja");
  const cerradas = await AsignacionSeccion.find({ fechaFin: { $ne: null } }).lean();
  assert.equal(cerradas.length, 1);
  assert.equal(String(cerradas[0].socioId), id);
  assert.equal(cerradas[0].fechaFin?.toISOString(), "2027-01-01T00:00:00.000Z");
});

test("rechaza una fecha que falta o no es válida, y campos de más", async () => {
  for (const cuerpo of [{}, { fechaBaja: "ayer" }, { fechaBaja: "2027-01-01", motivo: "x" }]) {
    await comprobarRechazo(await baja(cuerpo), 400, "DATOS_INVALIDOS");
  }
});

test("si la fecha es anterior a la entrada en la sección, tampoco cambia el estado", async () => {
  await comprobarRechazo(await baja({ fechaBaja: "2026-09-14" }), 400, "FECHA_NO_VALIDA");
});

test("si la persona no existe, responde 404", async () => {
  for (const otro of ["nuevo", "000000000000000000000000"]) {
    await comprobarRechazo(await baja({ fechaBaja: "2027-01-01" }, otro), 404, "SOCIO_NO_ENCONTRADO");
  }
});

test("sin sesión responde 401", async () => {
  await comprobarRechazo(await baja({ fechaBaja: "2027-01-01" }, id, {}), 401, "SESION_NO_VALIDA");
});

test("una segunda baja responde 409 y conserva la primera fecha", async () => {
  await baja({ fechaBaja: "2027-01-01" });
  const respuesta = await baja({ fechaBaja: "2027-01-05" });

  assert.equal(respuesta.status, 409);
  assert.equal(((await respuesta.json()) as { code: string }).code, "SOCIO_NO_DISPONIBLE");
  const asignacion = await AsignacionSeccion.findOne({ socioId: id }).lean();
  assert.equal(asignacion?.fechaFin?.toISOString(), "2027-01-01T00:00:00.000Z");
});
