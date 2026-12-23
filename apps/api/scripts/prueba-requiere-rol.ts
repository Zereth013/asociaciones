import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import type { Types } from "mongoose";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { requiereRol } from "../src/middleware/requiereRol.js";
import { requiereSesion } from "../src/middleware/requiereSesion.js";
import { Sesion } from "../src/models/sesiones.js";
import { Usuario, type Rol } from "../src/models/usuario.js";
import { crearAppPruebas } from "./_app-pruebas.js";
import { conectarBdPruebas, desconectarBd, limpiarColecciones } from "./_db-pruebas.js";

const { dbName } = await conectarBdPruebas();
const RESPUESTA_NO_VALIDA = {
  code: "SESION_NO_VALIDA",
  message: "Sesión no válida",
};
const RESPUESTA_SIN_PERMISO = {
  code: "ROL_NO_AUTORIZADO",
  message: "No tienes permiso para esta acción",
};

let server: Server | undefined;
let baseUrl = "";

const app = crearAppPruebas((pruebas) => {
  pruebas.get("/api/prueba-rol-admin", requiereSesion, requiereRol("admin"), (_req, res) => {
    res.json({ ok: true });
  });
  pruebas.get("/api/prueba-rol-gestion", requiereSesion, requiereRol("admin", "responsable"), (_req, res) => {
    res.json({ ok: true });
  });
  pruebas.get("/api/prueba-rol-vacio", requiereSesion, requiereRol(), (_req, res) => {
    res.json({ ok: true });
  });
  // Uso indebido del middleware sin sesión previa: debe fallar cerrado.
  pruebas.get("/api/prueba-rol-sin-sesion", requiereRol("admin"), (_req, res) => {
    res.json({ ok: true });
  });
});

async function arrancarApp(): Promise<void> {
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server!.address();
  if (!addr || typeof addr === "string") {
    throw new Error("No se pudo obtener el puerto del servidor de prueba");
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
}

async function pararApp(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server!.close((err) => (err ? reject(err) : resolve())));
}

async function limpiarEstado(): Promise<void> {
  await limpiarColecciones("usuarios", "sesiones");
}

async function crearIdentidad(rol: Rol): Promise<{ usuarioId: Types.ObjectId; token: string }> {
  const usuario = await Usuario.create({
    email: `rol-${randomBytes(8).toString("hex")}@ejemplo.com`,
    passwordHash: "hash-no-usado-por-este-test",
    rol,
    activo: true,
  });
  const token = randomBytes(32).toString("base64url");
  await Sesion.create({
    usuarioId: usuario._id,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiraEn: new Date(Date.now() + 60_000),
    revocadaEn: null,
    ultimoUso: new Date(),
    ip: null,
    userAgent: null,
    createdAt: new Date(),
  });
  return { usuarioId: usuario._id, token };
}

function pedir(ruta: string, token?: string): Promise<Response> {
  const headers: Record<string, string> = {};
  if (token !== undefined) headers.cookie = `${SESION_COOKIE}=${token}`;
  return fetch(`${baseUrl}${ruta}`, { headers });
}

async function assertDenegado(respuesta: Response, caso: string): Promise<void> {
  assert.equal(respuesta.status, 403, `${caso}: responde 403`);
  assert.deepStrictEqual(await respuesta.json(), RESPUESTA_SIN_PERMISO, `${caso}: código y mensaje fijos`);
  assert.deepStrictEqual(respuesta.headers.getSetCookie(), [], `${caso}: no emite cookies`);
}

async function assertPermitido(respuesta: Response, caso: string): Promise<void> {
  assert.equal(respuesta.status, 200, `${caso}: responde 200`);
  assert.deepStrictEqual(await respuesta.json(), { ok: true }, `${caso}: pasa al handler`);
}

// Primero los rechazos: ningún caso permitido puede enmascarar un fallo cerrado.
async function probarAccesosDenegados(): Promise<void> {
  await limpiarEstado();

  const familia = await crearIdentidad("familia");
  await assertDenegado(await pedir("/api/prueba-rol-admin", familia.token), "familia en ruta de admin");

  const socio = await crearIdentidad("socio");
  await assertDenegado(await pedir("/api/prueba-rol-admin", socio.token), "socio en ruta de admin");

  const responsable = await crearIdentidad("responsable");
  await assertDenegado(await pedir("/api/prueba-rol-admin", responsable.token), "responsable en ruta solo de admin");

  const admin = await crearIdentidad("admin");
  await assertDenegado(await pedir("/api/prueba-rol-vacio", admin.token), "lista de roles vacía");

  const sinSesion = await pedir("/api/prueba-rol-sin-sesion");
  assert.equal(sinSesion.status, 401, "sin requiereSesion previo responde 401");
  assert.deepStrictEqual(await sinSesion.json(), RESPUESTA_NO_VALIDA);

  console.log("OK - accesos denegados: 403 ROL_NO_AUTORIZADO (y 401 sin sesión previa)");
}

async function probarAccesosPermitidos(): Promise<void> {
  await limpiarEstado();

  const admin = await crearIdentidad("admin");
  await assertPermitido(await pedir("/api/prueba-rol-admin", admin.token), "admin en ruta de admin");
  await assertPermitido(await pedir("/api/prueba-rol-gestion", admin.token), "admin en ruta de gestión");

  const responsable = await crearIdentidad("responsable");
  await assertPermitido(await pedir("/api/prueba-rol-gestion", responsable.token), "responsable en ruta de gestión");

  // El rol se lee de la BD en cada petición, no del token ni de la sesión.
  const cambio = await crearIdentidad("familia");
  await assertDenegado(await pedir("/api/prueba-rol-gestion", cambio.token), "familia antes del cambio de rol");
  await Usuario.updateOne({ _id: cambio.usuarioId }, { $set: { rol: "admin" } });
  await assertPermitido(await pedir("/api/prueba-rol-gestion", cambio.token), "mismo usuario tras subir a admin en BD");

  console.log("OK - accesos permitidos y rol leído de BD en cada petición");
}

try {
  console.log(`BD de pruebas: ${dbName}`);
  await Usuario.init();
  await Sesion.init();
  await arrancarApp();
  await probarAccesosDenegados();
  await probarAccesosPermitidos();
} catch (err) {
  const mensaje = err instanceof Error ? (err.stack ?? err.message) : String(err);
  console.error(`FALLO - requiereRol\n${mensaje}`);
  process.exitCode = 1;
} finally {
  try {
    await limpiarEstado();
  } catch (err) {
    console.error("Error limpiando BD de pruebas:", err);
    process.exitCode = 1;
  }
  try {
    await pararApp();
  } catch (err) {
    console.error("Error cerrando servidor de prueba:", err);
    process.exitCode = 1;
  }
  try {
    await desconectarBd();
  } catch (err) {
    console.error("Error desconectando BD:", err);
    process.exitCode = 1;
  }
}
