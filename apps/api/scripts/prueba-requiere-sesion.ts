import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import mongoose, { type Types } from "mongoose";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { requiereSesion } from "../src/middleware/requiereSesion.js";
import { Sesion } from "../src/models/sesiones.js";
import { Usuario, type Rol } from "../src/models/usuario.js";
import { esRequestAutenticado } from "../src/types/autenticacion.js";
import { crearAppPruebas } from "./_app-pruebas.js";
import { conectarBdPruebas, desconectarBd, limpiarColecciones } from "./_db-pruebas.js";

const COOKIE = SESION_COOKIE;
const RESPUESTA_NO_VALIDA = {
  code: "SESION_NO_VALIDA",
  message: "Sesión no válida",
};
const { dbName } = await conectarBdPruebas();

let server: Server | undefined;
let baseUrl = "";

const app = crearAppPruebas((pruebas) => {
  pruebas.get("/api/prueba-requiere-sesion", requiereSesion, (req, res) => {
    if (!esRequestAutenticado(req)) {
      res.status(500).json({ code: "ERROR_INTERNO", message: "Error interno" });
      return;
    }

    res.json({
      autenticacion: {
        _id: req.autenticacion._id.toString(),
        rol: req.autenticacion.rol,
        sesionId: req.autenticacion.sesionId.toString(),
      },
    });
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

async function crearUsuario(opciones: { activo?: boolean; rol?: Rol } = {}): Promise<Types.ObjectId> {
  const usuario = await Usuario.create({
    email: `middleware-${randomBytes(8).toString("hex")}@ejemplo.com`,
    passwordHash: "hash-no-usado-por-este-test",
    rol: opciones.rol ?? "familia",
    activo: opciones.activo ?? true,
  });
  return usuario._id;
}

async function crearSesion(
  usuarioId: Types.ObjectId,
  opciones: { expiraEn?: Date; revocadaEn?: Date | null; ultimoUso?: Date } = {},
): Promise<{ token: string; sesionId: Types.ObjectId; ultimoUso: Date }> {
  const token = randomBytes(32).toString("base64url");
  const ahora = new Date();
  const ultimoUso = opciones.ultimoUso ?? ahora;
  const sesion = await Sesion.create({
    usuarioId,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiraEn: opciones.expiraEn ?? new Date(ahora.getTime() + 60_000),
    revocadaEn: opciones.revocadaEn ?? null,
    ultimoUso,
    ip: null,
    userAgent: null,
    createdAt: ahora,
  });
  return { token, sesionId: sesion._id, ultimoUso };
}

async function solicitar(token?: string): Promise<Response> {
  const headers: Record<string, string> = {};
  if (token !== undefined) headers.cookie = `${COOKIE}=${token}`;
  return fetch(`${baseUrl}/api/prueba-requiere-sesion`, { headers });
}

// Limitación conocida (MVP, igual que login): se compara el cuerpo fijo del contrato,
// no el tiempo de respuesta ni cabeceras secundarias entre casos. Una diferencia de
// tiempo/cabeceras podría filtrar el motivo del rechazo.
async function probarSesionNoValida(token: string | undefined, caso: string): Promise<void> {
  const respuesta = await solicitar(token);
  const cuerpoTexto = await respuesta.text();
  const cuerpo = JSON.parse(cuerpoTexto) as unknown;
  assert.equal(respuesta.status, 401, `${caso}: responde 401`);
  assert.deepStrictEqual(cuerpo, RESPUESTA_NO_VALIDA, `${caso}: no revela el motivo del rechazo`);
  assert.deepStrictEqual(respuesta.headers.getSetCookie(), [], `${caso}: no emite cookies`);
}

async function probarRechazos(): Promise<void> {
  await limpiarEstado();

  await probarSesionNoValida(undefined, "cookie ausente");
  await probarSesionNoValida("", "cookie vacía");
  await probarSesionNoValida("%%%no-base64url###", "cookie malformada");
  // Nota: en este entorno llega al middleware (Node no corta por tamaño). En producción,
  // un proxy/límite de cabeceras podría rechazar antes con 431; no lo cubre este test.
  await probarSesionNoValida("a".repeat(4096), "cookie demasiado larga");
  await probarSesionNoValida(randomBytes(32).toString("base64url"), "token inexistente");

  const usuarioId = await crearUsuario();
  const sesionCaducada = await crearSesion(usuarioId, { expiraEn: new Date(Date.now() - 1_000) });
  await probarSesionNoValida(sesionCaducada.token, "sesión caducada");

  const sesionRevocada = await crearSesion(usuarioId, { revocadaEn: new Date() });
  await probarSesionNoValida(sesionRevocada.token, "sesión revocada");

  const usuarioInactivoId = await crearUsuario({ activo: false });
  const sesionUsuarioInactivo = await crearSesion(usuarioInactivoId);
  await probarSesionNoValida(sesionUsuarioInactivo.token, "usuario desactivado");

  const usuarioEliminadoId = new mongoose.Types.ObjectId();
  const sesionUsuarioInexistente = await crearSesion(usuarioEliminadoId);
  await probarSesionNoValida(sesionUsuarioInexistente.token, "usuario inexistente");

  const usuariosAntes = await Usuario.countDocuments();
  const sesionesAntes = await Sesion.countDocuments();
  // Repetimos un rechazo de cada tipo con estado en BD para confirmar que el middleware no escribe.
  await probarSesionNoValida(sesionCaducada.token, "sesión caducada (sin escritura)");
  await probarSesionNoValida(sesionRevocada.token, "sesión revocada (sin escritura)");
  await probarSesionNoValida(sesionUsuarioInactivo.token, "usuario desactivado (sin escritura)");
  await probarSesionNoValida(sesionUsuarioInexistente.token, "usuario inexistente (sin escritura)");
  assert.equal(await Usuario.countDocuments(), usuariosAntes, "un rechazo no crea ni modifica usuarios");
  assert.equal(await Sesion.countDocuments(), sesionesAntes, "un rechazo no crea ni modifica sesiones");

  const sesionCaducadaDb = await Sesion.findById(sesionCaducada.sesionId).lean();
  assert.ok(sesionCaducadaDb);
  assert.equal(sesionCaducadaDb.revocadaEn, null, "rechazar una sesión caducada no la revoca");
}

async function probarSesionValida(): Promise<void> {
  await limpiarEstado();
  const usuarioId = await crearUsuario({ rol: "familia" });
  const ultimoUsoOriginal = new Date(Date.now() - 10_000);
  const sesion = await crearSesion(usuarioId, { ultimoUso: ultimoUsoOriginal });

  await Usuario.updateOne({ _id: usuarioId }, { $set: { rol: "socio" } });
  const respuesta = await solicitar(sesion.token);
  const cuerpoTexto = await respuesta.text();
  const cuerpo = JSON.parse(cuerpoTexto) as Record<string, unknown>;

  assert.equal(respuesta.status, 200);
  assert.deepStrictEqual(respuesta.headers.getSetCookie(), [], "una petición autenticada no emite cookies");
  assert.deepStrictEqual(Object.keys(cuerpo), ["autenticacion"]);
  assert.equal(JSON.stringify(cuerpo).includes(sesion.token), false);
  const autenticacion = cuerpo.autenticacion as Record<string, unknown>;
  assert.deepStrictEqual(
    Object.keys(autenticacion).sort(),
    ["_id", "rol", "sesionId"],
    "solo adjunta la identidad mínima",
  );
  assert.equal(autenticacion._id, usuarioId.toString());
  assert.equal(autenticacion.rol, "socio", "el rol procede del usuario consultado en esta petición");
  assert.equal(autenticacion.sesionId, sesion.sesionId.toString());

  const sesionPersistida = await Sesion.findById(sesion.sesionId).lean();
  assert.ok(sesionPersistida);
  assert.equal(sesionPersistida.ultimoUso.getTime(), ultimoUsoOriginal.getTime(), "el MVP no actualiza ultimoUso");
}

try {
  console.log(`BD de pruebas: ${dbName}`);
  await Usuario.init();
  await Sesion.init();
  await arrancarApp();
  await probarRechazos();
  console.log("OK - rechazos de sesión responden 401 con el mismo código y cuerpo");
  await probarSesionValida();
  console.log("OK - sesión vigente adjunta solo identidad actual de BD y no actualiza ultimoUso");
} catch (err) {
  const mensaje = err instanceof Error ? err.message : String(err);
  console.error(`FALLO - requiereSesion\n  ${mensaje}`);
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
