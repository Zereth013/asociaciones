import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import type { Types } from "mongoose";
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
  // Ruta protegida usada para comprobar que la cookie revocada ya no sirve.
  pruebas.get("/api/prueba-logout-protegida", requiereSesion, (req, res) => {
    if (!esRequestAutenticado(req)) {
      res.status(500).json({ code: "ERROR_INTERNO", message: "Error interno" });
      return;
    }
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

async function crearUsuario(opciones: { activo?: boolean; rol?: Rol } = {}): Promise<Types.ObjectId> {
  const usuario = await Usuario.create({
    email: `logout-${randomBytes(8).toString("hex")}@ejemplo.com`,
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

async function pedirLogout(token?: string): Promise<Response> {
  const headers: Record<string, string> = {};
  if (token !== undefined) headers.cookie = `${COOKIE}=${token}`;
  return fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers });
}

function leerCookieSet(respuesta: Response, nombre: string): string | undefined {
  return respuesta.headers.getSetCookie().find((c) => c.startsWith(`${nombre}=`));
}

function assertCookieBorrada(respuesta: Response, caso: string): void {
  const cookie = leerCookieSet(respuesta, COOKIE);
  assert.ok(cookie, `${caso}: emite Set-Cookie para ${COOKIE}`);
  assert.match(cookie, new RegExp(`^${COOKIE}=`), `${caso}: borra la cookie ${COOKIE}`);
  // Valor vacío (nombre=; o nombre="";) y expiración en el pasado.
  assert.match(cookie, new RegExp(`^${COOKIE}=(;|"")`), `${caso}: valor de cookie vacío`);
  assert.match(cookie, /Path=\//i, `${caso}: conserva Path=/`);
  const matchExpires = cookie.match(/Expires=([^;]+)/i);
  assert.ok(matchExpires, `${caso}: incluye Expires`);
  const expires = new Date(matchExpires[1]);
  assert.ok(!Number.isNaN(expires.getTime()), `${caso}: Expires parseable`);
  assert.ok(expires.getTime() < Date.now(), `${caso}: Expires en el pasado`);
  // Mismas opciones relevantes que al crear la cookie (según opcionesCookieSesion en dev)
  assert.match(cookie, /HttpOnly/i, `${caso}: HttpOnly`);
  assert.match(cookie, /SameSite=Strict/i, `${caso}: SameSite=Strict`);
}

async function assertRespuestaLogoutOk(respuesta: Response, caso: string): Promise<void> {
  assert.equal(respuesta.status, 200, `${caso}: responde 200`);
  const cuerpo = await respuesta.text();
  assert.equal(cuerpo, "", `${caso}: sin cuerpo`);
  assertCookieBorrada(respuesta, caso);
}

async function probarLogoutSinCookie(): Promise<void> {
  await limpiarEstado();
  const respuesta = await pedirLogout(undefined);
  await assertRespuestaLogoutOk(respuesta, "logout sin cookie");
  console.log("OK - logout sin cookie devuelve 200, sin cuerpo y borra la cookie");
}

async function probarLogoutSesionValida(): Promise<void> {
  await limpiarEstado();
  const usuarioId = await crearUsuario();
  const sesion = await crearSesion(usuarioId);

  const respuesta = await pedirLogout(sesion.token);
  await assertRespuestaLogoutOk(respuesta, "logout con sesión válida");

  const sesionDb = await Sesion.findById(sesion.sesionId).lean();
  assert.ok(sesionDb, "la sesión sigue existiendo (revocar no borra)");
  assert.ok(sesionDb.revocadaEn instanceof Date, "revocadaEn queda con fecha");
  console.log("OK - logout con sesión válida revoca en BD, conserva el documento y borra la cookie");

  // Caso 3: la misma cookie ya no sirve en una ruta protegida.
  const respuestaProtegida = await fetch(`${baseUrl}/api/prueba-logout-protegida`, {
    headers: { cookie: `${COOKIE}=${sesion.token}` },
  });
  const cuerpoProtegida = (await respuestaProtegida.json()) as unknown;
  assert.equal(respuestaProtegida.status, 401, "cookie revocada: responde 401");
  assert.deepStrictEqual(cuerpoProtegida, RESPUESTA_NO_VALIDA, "cookie revocada: error indistinguible");
  assert.deepStrictEqual(respuestaProtegida.headers.getSetCookie(), [], "cookie revocada: no emite cookies");
  console.log("OK - tras logout la misma cookie ya no autentica (401 SESION_NO_VALIDA)");
}

async function probarLogoutRepetido(): Promise<void> {
  await limpiarEstado();
  const usuarioId = await crearUsuario();
  const sesion = await crearSesion(usuarioId);

  const r1 = await pedirLogout(sesion.token);
  await assertRespuestaLogoutOk(r1, "logout repetido (1ª vez)");
  const trasPrimero = await Sesion.findById(sesion.sesionId).lean();
  assert.ok(trasPrimero?.revocadaEn instanceof Date);
  const revocadaEnPrimera = trasPrimero.revocadaEn.toISOString();

  const r2 = await pedirLogout(sesion.token);
  await assertRespuestaLogoutOk(r2, "logout repetido (2ª vez)");
  const trasSegundo = await Sesion.findById(sesion.sesionId).lean();
  assert.ok(trasSegundo?.revocadaEn instanceof Date);
  assert.equal(
    trasSegundo.revocadaEn.toISOString(),
    revocadaEnPrimera,
    "la segunda llamada no sobrescribe revocadaEn (filtro revocadaEn:null funciona)",
  );
  console.log("OK - logout repetido responde 200 y no sobrescribe revocadaEn");
}

async function probarLogoutSesionCaducada(): Promise<void> {
  await limpiarEstado();
  const usuarioId = await crearUsuario();
  const sesion = await crearSesion(usuarioId, { expiraEn: new Date(Date.now() - 1_000) });

  const respuesta = await pedirLogout(sesion.token);
  await assertRespuestaLogoutOk(respuesta, "logout con sesión caducada");

  const sesionDb = await Sesion.findById(sesion.sesionId).lean();
  assert.ok(sesionDb, "la sesión caducada sigue existiendo");
  assert.equal(sesionDb.revocadaEn, null, "logout no revoca una sesión ya caducada (no dependía de su validez)");
  console.log("OK - logout con sesión caducada devuelve 200, borra cookie y no modifica revocadaEn");
}

async function probarLogoutFalloBd(): Promise<void> {
  await limpiarEstado();
  const usuarioId = await crearUsuario();
  const sesion = await crearSesion(usuarioId);

  const mensajeFallo = "FALLO_PRUEBA_UPDATEONE_LOGOUT";
  const descriptor = Object.getOwnPropertyDescriptor(Sesion, "updateOne");
  const originalConsoleError = console.error;
  let errorRegistrado = false;

  console.error = (...args: unknown[]) => {
    if (args.some((a) => a instanceof Error && a.message === mensajeFallo)) {
      errorRegistrado = true;
    }
  };
  Object.defineProperty(Sesion, "updateOne", {
    configurable: true,
    writable: true,
    value: async () => {
      throw new Error(mensajeFallo);
    },
  });

  let respuesta: Response;
  try {
    respuesta = await pedirLogout(sesion.token);
  } finally {
    console.error = originalConsoleError;
    if (descriptor) {
      Object.defineProperty(Sesion, "updateOne", descriptor);
    } else {
      Reflect.deleteProperty(Sesion, "updateOne");
    }
  }

  await assertRespuestaLogoutOk(respuesta, "logout con fallo de BD");
  assert.equal(errorRegistrado, true, "el fallo de BD queda registrado en console.error");

  const sesionDb = await Sesion.findById(sesion.sesionId).lean();
  assert.ok(sesionDb);
  assert.equal(
    sesionDb.revocadaEn,
    null,
    "si falla la BD la sesión no queda revocada, pero el usuario sí sale (cookie borrada)",
  );
  console.log("OK - fallo de BD en logout responde 200, borra cookie y registra el error");
}

try {
  console.log(`BD de pruebas: ${dbName}`);
  await Usuario.init();
  await Sesion.init();
  await arrancarApp();

  await probarLogoutSinCookie();
  await probarLogoutSesionValida();
  await probarLogoutRepetido();
  await probarLogoutSesionCaducada();
  await probarLogoutFalloBd();
} catch (err) {
  const mensaje = err instanceof Error ? (err.stack ?? err.message) : String(err);
  console.error(`FALLO - logout\n${mensaje}`);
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
