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

/** Qué puede un scouter: ver a los educandos de su sección y toda la salud, y modificar su ficha (D-43, D-45, D-47). */
await conectarBdPruebas();
await reiniciarBdPruebas();

const servidor = app.listen(0, "127.0.0.1");
await new Promise((resolve) => servidor.once("listening", resolve));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await desconectarBd();
});

const [manada, tropa] = await Seccion.create([
  { nombre: "Manada", orden: 1 },
  { nombre: "Tropa", orden: 2 },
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

const pedir = (ruta: string, quien: string) => fetch(`${url}${ruta}`, { headers: { cookie: quien } });
const enviar = (ruta: string, metodo: string, cuerpo: unknown, quien: string) =>
  fetch(`${url}${ruta}`, {
    method: metodo,
    headers: { "content-type": "application/json", cookie: quien },
    body: JSON.stringify(cuerpo),
  });

async function crearSocio(nombre: string, funcion: "educando" | "scouter", seccion: typeof manada) {
  const socio = await Socio.create({ nombre, apellidos: "Gil", funcion, estado: "activo", fechaAlta: "2026-09-15" });
  await AsignacionSeccion.create({ socioId: socio._id, seccionId: seccion._id, fechaInicio: "2026-09-15" });
  return String(socio._id);
}

const eva = await crearSocio("Eva", "scouter", manada);
const companera = await crearSocio("Noa", "scouter", manada);
const lobato = await crearSocio("Leo", "educando", manada);
const deTropa = await crearSocio("Lía", "educando", tropa);
await Socio.create({ nombre: "Max", apellidos: "Gil", estado: "baja", fechaAlta: "2026-09-15" });

// Eva entra con la cuenta que le da el administrador.
const alta = await enviar(`/socios/${eva}/acceso`, "POST", { email: "eva@ejemplo.com" }, cookie);
const { acceso: cuenta } = (await alta.json()) as { acceso: { email: string; password: string } };
const entrada = await enviar("/auth/login", "POST", cuenta, "");
const deEva = entrada.headers
  .getSetCookie()
  .find((c) => c.startsWith(`${SESION_COOKIE}=`))
  ?.split(";")[0];
assert.ok(deEva);

test("ve las secciones y el listado, sin las bajas", async () => {
  assert.equal((await pedir("/secciones", deEva)).status, 200);
  const nombres = async (quien: string) => {
    const { socios } = (await (await pedir("/socios", quien)).json()) as { socios: { nombre: string }[] };
    return socios.map((socio) => socio.nombre).sort();
  };
  assert.deepStrictEqual(await nombres(deEva), ["Eva", "Leo", "Lía", "Noa"]);
  assert.deepStrictEqual(await nombres(cookie), ["Eva", "Leo", "Lía", "Max", "Noa"]);
});

test("ve su ficha y las de los educandos de su sección", async () => {
  for (const id of [eva, lobato]) assert.equal((await pedir(`/socios/${id}`, deEva)).status, 200);
});

test("no ve la ficha de otra sección ni la de otro scouter; el administrador, sí", async () => {
  for (const id of [deTropa, companera]) {
    const respuesta = await pedir(`/socios/${id}`, deEva);
    assert.equal(respuesta.status, 403);
    assert.equal(((await respuesta.json()) as { code: string }).code, "SIN_PERMISO");
    assert.equal((await pedir(`/socios/${id}`, cookie)).status, 200);
  }
});

test("ve la salud de cualquier sección, pero no la modifica", async () => {
  assert.equal((await pedir(`/socios/${deTropa}/salud`, deEva)).status, 200);
  const datos = { alergiasAlimentarias: "", otrasAlergias: "", informacionMedica: "", medicacion: "" };
  assert.equal((await enviar(`/socios/${lobato}/salud`, "PUT", datos, deEva)).status, 403);
});

test("no hace altas, bajas, cambios de sección, activaciones ni cuentas", async () => {
  assert.equal((await enviar("/socios", "POST", {}, deEva)).status, 403);
  for (const accion of ["baja", "seccion", "activar", "acceso"]) {
    assert.equal((await enviar(`/socios/${lobato}/${accion}`, "POST", {}, deEva)).status, 403);
  }
  assert.equal((await enviar(`/socios/${lobato}`, "PATCH", { nombre: "Otro" }, deEva)).status, 403);
});

test("modifica su propia ficha, pero no su función, y ninguna otra", async () => {
  // La web envía el formulario entero: repetir la función que ya tiene no es cambiarla.
  const cambios = { municipio: "Villa Inventada", funcion: "scouter" };
  const respuesta = await enviar(`/socios/${eva}`, "PATCH", cambios, deEva);
  assert.equal(respuesta.status, 200);
  const { socio } = (await respuesta.json()) as { socio: { municipio: string } };
  assert.equal(socio.municipio, "Villa Inventada");

  assert.equal((await enviar(`/socios/${eva}`, "PATCH", { funcion: "educando" }, deEva)).status, 403);
  assert.equal((await enviar(`/socios/${eva}/salud`, "PUT", {}, deEva)).status, 403);
  for (const id of [companera, lobato, deTropa]) {
    assert.equal((await enviar(`/socios/${id}`, "PATCH", { municipio: "Otra" }, deEva)).status, 403);
  }
  assert.equal(await Socio.countDocuments({ municipio: "Otra" }), 0);
  assert.equal((await Socio.findById(eva).lean())?.funcion, "scouter");
});

// Modifica las asignaciones: tiene que ser la última.
test("al cambiar de sección deja de ver a los anteriores y ve a los nuevos", async () => {
  const cambio = { seccionId: String(tropa._id), fecha: "2027-01-01" };
  assert.equal((await enviar(`/socios/${eva}/seccion`, "POST", cambio, cookie)).status, 200);

  assert.equal((await pedir(`/socios/${lobato}`, deEva)).status, 403);
  assert.equal((await pedir(`/socios/${deTropa}`, deEva)).status, 200);
});
