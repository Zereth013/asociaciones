import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import argon2 from "argon2";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { requiereSesion } from "../src/middleware/requiereSesion.js";
import { Sesion } from "../src/models/sesiones.js";
import { Usuario } from "../src/models/usuario.js";
import { esRequestAutenticado } from "../src/types/autenticacion.js";
import { crearAppPruebas } from "./_app-pruebas.js";
import { conectarBdPruebas, desconectarBd, limpiarColecciones } from "./_db-pruebas.js";

const { dbName } = await conectarBdPruebas();
const PASSWORD = randomBytes(24).toString("base64url");
const EMAIL = `cookie-${randomBytes(8).toString("hex")}@ejemplo.com`;
const RESPUESTA_NO_VALIDA = {
  code: "SESION_NO_VALIDA",
  message: "Sesión no válida",
};

let server: Server | undefined;
let baseUrl = "";

const app = crearAppPruebas((pruebas) => {
  pruebas.get("/api/prueba-nombre-cookie", requiereSesion, (req, res) => {
    if (!esRequestAutenticado(req)) {
      res.status(500).json({ code: "ERROR_INTERNO", message: "Error interno" });
      return;
    }
    res.json({ rol: req.autenticacion.rol });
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
  await limpiarColecciones("usuarios", "tutores", "socios", "sesiones");
}

function leerCookie(respuesta: Response): string | undefined {
  return respuesta.headers.getSetCookie().find((valor) => valor.startsWith(`${SESION_COOKIE}=`));
}

function tokenDe(cabecera: string): string {
  return cabecera.slice(`${SESION_COOKIE}=`.length).split(";")[0];
}

async function verificarNombreCompartido(): Promise<void> {
  await limpiarEstado();
  const passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  await Usuario.create({ email: EMAIL, passwordHash, rol: "familia", activo: true });

  // Login: la cookie emitida lleva el nombre compartido.
  const respuestaLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  assert.equal(respuestaLogin.status, 200, "login con credenciales correctas responde 200");
  const cookieLogin = leerCookie(respuestaLogin);
  assert.ok(cookieLogin, `login emite Set-Cookie para ${SESION_COOKIE}`);
  const token = tokenDe(cookieLogin);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/, "la cookie contiene el token de 256 bits");
  console.log(`OK - login usa la cookie compartida ${SESION_COOKIE}`);

  // Middleware: acepta una cookie enviada con ese mismo nombre.
  const protegida = await fetch(`${baseUrl}/api/prueba-nombre-cookie`, {
    headers: { cookie: `${SESION_COOKIE}=${token}` },
  });
  assert.equal(protegida.status, 200, "la ruta protegida acepta la cookie del login");
  assert.deepStrictEqual(await protegida.json(), { rol: "familia" });
  console.log("OK - requiereSesion lee la cookie compartida");

  // Logout: lee esa cookie, revoca su sesión y la borra con el mismo nombre.
  const respuestaLogout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { cookie: `${SESION_COOKIE}=${token}` },
  });
  assert.equal(respuestaLogout.status, 200, "logout responde 200");
  const cookieLogout = leerCookie(respuestaLogout);
  assert.ok(cookieLogout, `logout emite Set-Cookie para ${SESION_COOKIE}`);
  assert.match(cookieLogout, new RegExp(`^${SESION_COOKIE}=(;|"")`), "logout vacía la cookie compartida");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sesion = await Sesion.findOne({ tokenHash }).lean();
  assert.ok(sesion, "la sesión del token de la cookie existe en BD");
  assert.ok(sesion.revocadaEn instanceof Date, "logout revocó esa sesión, no otra");
  console.log(`OK - logout lee y borra ${SESION_COOKIE} y revoca esa sesión`);

  // La misma cookie compartida deja de autenticar.
  const trasLogout = await fetch(`${baseUrl}/api/prueba-nombre-cookie`, {
    headers: { cookie: `${SESION_COOKIE}=${token}` },
  });
  assert.equal(trasLogout.status, 401, "la cookie revocada ya no autentica");
  assert.deepStrictEqual(await trasLogout.json(), RESPUESTA_NO_VALIDA);
  console.log("OK - tras el logout la cookie compartida ya no autentica");
}

try {
  assert.equal(SESION_COOKIE, "sid", "el nombre público de la cookie sigue siendo sid");
  console.log(`BD de pruebas: ${dbName}`);
  await Usuario.init();
  await Sesion.init();
  await arrancarApp();
  await verificarNombreCompartido();
} catch (err) {
  const mensaje = err instanceof Error ? (err.stack ?? err.message) : String(err);
  console.error(`FALLO - nombre compartido de la cookie\n${mensaje}`);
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
