import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import argon2 from "argon2";
import mongoose from "mongoose";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { env } from "../src/config/env.js";
import { DURACION_SESION_MS } from "../src/servicios/login.js";
import { Sesion } from "../src/models/sesiones.js";
import { Usuario } from "../src/models/usuario.js";
import { conectarBdPruebas, desconectarBd, limpiarColecciones } from "./_db-pruebas.js";

const NOMBRE_COOKIE = SESION_COOKIE;
const MENSAJE_FALLO_CREATE = "Fallo de prueba al persistir la sesión";
const USER_AGENT = "prueba-login-sesion/1.0".padEnd(300, "x");
const PASSWORD = randomBytes(24).toString("base64url");
const EMAIL = `sesion-${randomBytes(4).toString("hex")}@ejemplo.com`;
const { db, dbName } = await conectarBdPruebas();

let server: Server | undefined;
let baseUrl = "";

async function arrancarApp(): Promise<void> {
  const { app } = await import("../src/app.js");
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

function asegurar(condicion: unknown, nombre: string): asserts condicion {
  assert.ok(condicion, nombre);
}

async function probarLoginConSesion(): Promise<void> {
  await limpiarEstado();
  const passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const usuario = await Usuario.create({
    email: EMAIL,
    passwordHash,
    rol: "familia",
    activo: true,
  });

  const antes = Date.now();
  const respuesta = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": USER_AGENT,
    },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const cuerpoTexto = await respuesta.text();
  const cuerpo = JSON.parse(cuerpoTexto) as Record<string, unknown>;

  asegurar(respuesta.status === 200, `login devuelve 200; recibido ${respuesta.status}`);
  const cabeceraCookie = respuesta.headers
    .getSetCookie()
    .find((valor) => valor.startsWith(`${NOMBRE_COOKIE}=`));
  asegurar(cabeceraCookie, `login devuelve Set-Cookie para ${NOMBRE_COOKIE}`);
  asegurar(/;\s*HttpOnly(?:;|$)/i.test(cabeceraCookie), "cookie HttpOnly");
  asegurar(/;\s*SameSite=Strict(?:;|$)/i.test(cabeceraCookie), "cookie SameSite=Strict");
  asegurar(/;\s*Path=\/(?:;|$)/i.test(cabeceraCookie), "cookie con Path=/");
  asegurar(/;\s*Max-Age=86400(?:;|$)/i.test(cabeceraCookie), "cookie con duración de 24 horas");

  const tieneSecure = /;\s*Secure(?:;|$)/i.test(cabeceraCookie);
  assert.equal(tieneSecure, env.NODE_ENV === "production", "Secure depende de NODE_ENV");

  const tokenCookie = cabeceraCookie.slice(`${NOMBRE_COOKIE}=`.length).split(";")[0];
  asegurar(tokenCookie, "cookie contiene token");
  assert.match(tokenCookie, /^[A-Za-z0-9_-]{43}$/, "token aleatorio de 256 bits en base64url");

  assert.deepStrictEqual(Object.keys(cuerpo).sort(), ["usuario"], "el JSON no expone token ni hash");
  asegurar(typeof cuerpo.usuario === "object" && cuerpo.usuario !== null, "JSON contiene el usuario");
  const usuarioRespuesta = cuerpo.usuario as Record<string, unknown>;
  assert.deepStrictEqual(
    Object.keys(usuarioRespuesta).sort(),
    ["_id", "email", "rol"],
    "el JSON solo contiene _id, email y rol",
  );
  assert.equal(usuarioRespuesta._id, usuario._id.toString());
  assert.equal(usuarioRespuesta.email, EMAIL);
  assert.equal(JSON.stringify(cuerpo).includes(tokenCookie), false, "el token no aparece en el JSON");

  const tokenHash = createHash("sha256").update(tokenCookie).digest("hex");
  const sesion = await Sesion.findOne({ tokenHash }).lean();
  asegurar(sesion, "existe la sesión encontrada por el hash de la cookie");
  // Este test mide la sesión inmediatamente después del login, antes de cualquier uso posterior.
  assert.equal(sesion.usuarioId.toString(), usuario._id.toString());
  assert.equal(sesion.tokenHash, tokenHash);
  assert.equal(sesion.revocadaEn, null);
  assert.equal(sesion.expiraEn.getTime() - sesion.createdAt.getTime(), DURACION_SESION_MS);
  assert.ok(
    Math.abs(sesion.expiraEn.getTime() - Date.now() - DURACION_SESION_MS) <= 60_000,
    "la sesión expira en 24 horas, con margen de un minuto",
  );
  assert.equal(sesion.ultimoUso.getTime(), sesion.createdAt.getTime());
  assert.ok(sesion.createdAt.getTime() >= antes && sesion.createdAt.getTime() <= Date.now());
  assert.equal(sesion.userAgent, USER_AGENT.slice(0, 255));
  assert.equal(typeof sesion.ip, "string");

  const sesionConMetadatosLargos = new Sesion({
    usuarioId: usuario._id,
    tokenHash: randomBytes(32).toString("hex"),
    expiraEn: new Date(),
    revocadaEn: null,
    ultimoUso: new Date(),
    ip: "x".repeat(46),
    userAgent: "x".repeat(256),
    createdAt: new Date(),
  });
  await assert.rejects(
    () => sesionConMetadatosLargos.validate(),
    (error: unknown) =>
      error instanceof mongoose.Error.ValidationError &&
      Boolean(error.errors.ip) &&
      Boolean(error.errors.userAgent),
    "el esquema limita IP a 45 y userAgent a 255 caracteres",
  );

  const documento = await db.collection("sesiones").findOne({ _id: sesion._id });
  asegurar(documento, "el documento de sesión está persistido en MongoDB");
  assert.equal(JSON.stringify(documento).includes(tokenCookie), false, "MongoDB no guarda el token en claro");
  assert.equal(await db.collection("sesiones").findOne({ tokenHash: tokenCookie }), null);
}

async function probarFalloCreacionSesion(): Promise<void> {
  await limpiarEstado();
  const passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const usuario = await Usuario.create({
    email: EMAIL,
    passwordHash,
    rol: "familia",
    activo: true,
  });
  const sesionesAntes = await db.collection("sesiones").countDocuments();
  assert.equal(sesionesAntes, 0, "el caso de fallo comienza sin sesiones");
  const descriptorCreate = Object.getOwnPropertyDescriptor(Sesion, "create");
  let createFueInvocado = false;
  Object.defineProperty(Sesion, "create", {
    configurable: true,
    writable: true,
    value: async () => {
      createFueInvocado = true;
      throw new Error(MENSAJE_FALLO_CREATE);
    },
  });

  let respuesta: Response;
  try {
    respuesta = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
  } finally {
    if (descriptorCreate) {
      Object.defineProperty(Sesion, "create", descriptorCreate);
    } else {
      Reflect.deleteProperty(Sesion, "create");
    }
  }

  const cuerpoTexto = await respuesta.text();
  const cuerpo = JSON.parse(cuerpoTexto) as Record<string, unknown>;
  assert.equal(respuesta.status, 500);
  assert.equal(createFueInvocado, true, "el fallo se inyectó en Sesion.create");
  assert.equal(cuerpo.code, "ERROR_INTERNO");
  assert.equal(cuerpo.message, "Error interno");
  assert.equal(cuerpoTexto.includes(MENSAJE_FALLO_CREATE), false, "la respuesta no filtra el error interno");
  assert.deepStrictEqual(respuesta.headers.getSetCookie(), []);
  const sesionesDespues = await db.collection("sesiones").countDocuments();
  assert.equal(sesionesDespues, sesionesAntes, "el fallo no añadió documentos a sesiones");
  assert.equal(
    await db.collection("sesiones").countDocuments({ usuarioId: usuario._id }),
    0,
    "no quedó sesión para el usuario",
  );
}

try {
  console.log(`BD de pruebas: ${dbName}`);
  console.log(`NODE_ENV: ${env.NODE_ENV}`);
  await Sesion.init();
  await arrancarApp();
  await probarLoginConSesion();
  console.log("OK - login HTTP real crea sesión, guarda solo el hash y emite la cookie esperada");
  await probarFalloCreacionSesion();
  console.log("OK - fallo de Sesion.create devuelve 500, sin cookie ni sesión");
} catch (err) {
  const mensaje = err instanceof Error ? err.message : String(err);
  console.error(`FALLO - login con sesión\n  ${mensaje}`);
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
