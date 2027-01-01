import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { DatosSalud } from "../src/models/datosSalud.js";
import { Socio } from "../src/models/socio.js";
import { Usuario } from "../src/models/usuario.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";

/** `/api/socios/:id/salud`: datos de salud, en su propia colección (D-43). Todos inventados. */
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

const pedir = (idSocio = id, cabeceras: Record<string, string> = { cookie }) =>
  fetch(`${url}/socios/${idSocio}/salud`, { headers: cabeceras });
const guardar = (cuerpo: unknown, idSocio = id, cabeceras: Record<string, string> = { cookie }) =>
  fetch(`${url}/socios/${idSocio}/salud`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify(cuerpo),
  });

const datos = {
  alergiasAlimentarias: "Kiwi",
  otrasAlergias: "",
  informacionMedica: "Lleva gafas",
  medicacion: "",
};
interface Respuesta {
  salud: (Record<string, unknown> & { updatedAt: string }) | null;
}

test("si nunca se ha rellenado, devuelve null", async () => {
  const respuesta = await pedir();
  assert.equal(respuesta.status, 200);
  assert.deepStrictEqual(await respuesta.json(), { salud: null });
});

test("rechaza datos no válidos, sin guardar nada", async () => {
  for (const cambio of [{ medicacion: undefined }, { medicacion: "x".repeat(1001) }, { socioId: id }]) {
    const respuesta = await guardar({ ...datos, ...cambio });
    assert.equal(respuesta.status, 400);
    assert.equal(((await respuesta.json()) as { code: string }).code, "DATOS_INVALIDOS");
  }
  assert.equal(await DatosSalud.countDocuments(), 0);
});

test("guarda, devuelve solo lo necesario y apunta quién lo cambió", async () => {
  const respuesta = await guardar(datos);
  assert.equal(respuesta.status, 200);
  assert.ok(((await respuesta.json()) as Respuesta).salud);

  const { salud } = (await (await pedir()).json()) as Respuesta;
  assert.ok(salud);
  const { updatedAt, ...resto } = salud;
  assert.ok(!Number.isNaN(Date.parse(updatedAt)));
  assert.deepStrictEqual(resto, datos);
  const guardado = await DatosSalud.findOne({ socioId: id }).orFail().lean();
  const admin = await Usuario.findOne({ email: "admin@ejemplo.com" }).orFail();
  assert.equal(String(guardado.actualizadoPor), String(admin._id));
});

test("al guardar otra vez cambia el mismo documento, no crea otro", async () => {
  await guardar({ ...datos, alergiasAlimentarias: "Ninguna" });

  const documentos = await DatosSalud.find().lean();
  assert.equal(documentos.length, 1);
  assert.equal(documentos[0].alergiasAlimentarias, "Ninguna");
});

test("la salud no aparece en la ficha ni en el listado", async () => {
  for (const ruta of ["/socios", `/socios/${id}`]) {
    const texto = await (await fetch(`${url}${ruta}`, { headers: { cookie } })).text();
    assert.ok(texto.includes("Prado"));
    assert.ok(!texto.includes("gafas") && !texto.includes("informacionMedica"));
  }
});

test("si la persona no existe responde 404, y sin sesión, 401", async () => {
  const otra = "000000000000000000000000";
  assert.equal((await pedir(otra)).status, 404);
  assert.equal((await guardar(datos, otra)).status, 404);
  assert.equal((await pedir(id, {})).status, 401);
  assert.equal((await guardar(datos, id, {})).status, 401);
  assert.equal(await DatosSalud.countDocuments(), 1);
});
