import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { AsignacionSeccion } from "../src/models/asignacionSeccion.js";
import { Seccion } from "../src/models/seccion.js";
import { Socio } from "../src/models/socio.js";
import { Usuario } from "../src/models/usuario.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** `POST /api/socios/:id/acceso`: crea la cuenta de un scouter y la vincula a su ficha (D-45, D-47). */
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

const enviar = (ruta: string, cuerpo: unknown, cabeceras: Record<string, string> = { cookie }) =>
  fetch(`${url}${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify(cuerpo),
  });
const entrar = (email: string, password: string) => enviar("/auth/login", { email, password }, {});

async function crearSocio(cambios: object = {}) {
  const socio = await Socio.create({
    nombre: "Eva",
    apellidos: "Gil",
    funcion: "scouter",
    estado: "activo",
    fechaAlta: "2026-09-15",
    ...cambios,
  });
  await AsignacionSeccion.create({ socioId: socio._id, seccionId: manada._id, fechaInicio: "2026-09-15" });
  return String(socio._id);
}

async function comprobarRechazo(respuesta: Response, estado: number, codigo: string) {
  assert.equal(respuesta.status, estado);
  assert.equal(((await respuesta.json()) as { code: string }).code, codigo);
  assert.equal(await Usuario.countDocuments({ rol: "responsable" }), 0);
}

test("rechaza un correo no válido o campos de más, como el rol", async () => {
  const id = await crearSocio();
  for (const cuerpo of [{}, { email: "sin-arroba" }, { email: "eva@ejemplo.com", rol: "admin" }]) {
    await comprobarRechazo(await enviar(`/socios/${id}/acceso`, cuerpo), 400, "DATOS_INVALIDOS");
  }
});

test("no da acceso a educandos ni a quien está de baja, y no deja cuentas sueltas", async () => {
  for (const cambios of [{ funcion: "educando" }, { estado: "baja" }]) {
    const id = await crearSocio(cambios);
    const respuesta = await enviar(`/socios/${id}/acceso`, { email: "eva@ejemplo.com" });
    await comprobarRechazo(respuesta, 409, "SOCIO_NO_DISPONIBLE");
  }
});

test("rechaza un correo que ya tiene cuenta, una ficha que no existe y a quien no ha entrado", async () => {
  const id = await crearSocio();
  const email = "eva@ejemplo.com";
  await comprobarRechazo(await enviar(`/socios/${id}/acceso`, { email: "ADMIN@ejemplo.com" }), 409, "CORREO_DUPLICADO");
  const otra = "000000000000000000000000";
  await comprobarRechazo(await enviar(`/socios/${otra}/acceso`, { email }), 404, "SOCIO_NO_ENCONTRADO");
  await comprobarRechazo(await enviar(`/socios/${id}/acceso`, { email }, {}), 401, "SESION_NO_VALIDA");
});

test("crea la cuenta vinculada, sirve para entrar, no se repite y la baja la desactiva", async () => {
  const id = await crearSocio();
  const respuesta = await enviar(`/socios/${id}/acceso`, { email: " Eva@Ejemplo.com " });
  assert.equal(respuesta.status, 201);
  const { acceso: cuenta } = (await respuesta.json()) as { acceso: { email: string; password: string } };
  assert.equal(cuenta.email, "eva@ejemplo.com");

  const usuario = await Usuario.findOne({ email: cuenta.email }).orFail();
  assert.equal(usuario.rol, "responsable");
  assert.notEqual(usuario.passwordHash, cuenta.password);
  assert.equal(String((await Socio.findById(id).orFail()).usuarioId), String(usuario._id));
  assert.equal((await entrar(cuenta.email, cuenta.password)).status, 200);

  const repetida = await enviar(`/socios/${id}/acceso`, { email: "otra@ejemplo.com" });
  assert.equal(repetida.status, 409);
  assert.equal(await Usuario.countDocuments({ rol: "responsable" }), 1);

  assert.equal((await enviar(`/socios/${id}/baja`, { fechaBaja: "2027-01-01" })).status, 200);
  assert.equal((await entrar(cuenta.email, cuenta.password)).status, 403);
  assert.equal((await Usuario.findOne({ email: "admin@ejemplo.com" }).orFail()).activo, true);
});
