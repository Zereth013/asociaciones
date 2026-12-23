import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import type { Server } from "node:http";
import { conectarBdPruebas, desconectarBd, limpiarColecciones } from "./_db-pruebas.js";
import { Usuario } from "../src/models/usuario.js";

/**
 * Integración (BD real): POST /api/auth/login - cuenta desactivada.
 *
 * Contrato:
 * - contraseña correcta + cuenta desactivada => 403 CUENTA_DESACTIVADA, sin cookie.
 * - contraseña incorrecta + cuenta desactivada => 401 CREDENCIALES_NO_VALIDAS (genérico), sin cookie
 *   (no se revela el estado de la cuenta a quien no acierta la contraseña).
 */
const { dbName } = await conectarBdPruebas();

const PASSWORD_CONOCIDA = randomBytes(24).toString("base64url");
const PASSWORD_INCORRECTA = randomBytes(24).toString("base64url");
const EMAIL_DESACTIVADO = `desactivado-${randomBytes(4).toString("hex")}@ejemplo.com`;
const EMAIL_INEXISTENTE = `nadie-${randomBytes(4).toString("hex")}@ejemplo.com`;

type ResultadoHttp = { status: number; body: unknown; setCookie: string[] };

let server: Server | undefined;
let baseUrl = "";

async function arrancarApp(): Promise<void> {
  const { app } = await import("../src/app.js");
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server!.address();
  if (!addr || typeof addr === "string") throw new Error("No se pudo obtener el puerto del servidor de prueba");
  baseUrl = `http://127.0.0.1:${addr.port}`;
}

async function pararApp(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server!.close((err) => (err ? reject(err) : resolve())));
}

async function limpiarEstado(): Promise<void> {
  await limpiarColecciones("usuarios", "tutores", "socios");
}

async function crearUsuarioDesactivado(): Promise<void> {
  // Hash real (Argon2id), el mismo algoritmo que usa la app.
  const passwordHash = await argon2.hash(PASSWORD_CONOCIDA, { type: argon2.argon2id });
  await Usuario.create({
    email: EMAIL_DESACTIVADO,
    passwordHash,
    rol: "familia",
    activo: false,
  });
}

async function postLogin(email: string, password: string): Promise<ResultadoHttp> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = (await res.json().catch(() => null)) as unknown;
  const anyHeaders = res.headers as unknown as { getSetCookie?: () => string[] };
  const setCookie = typeof anyHeaders.getSetCookie === "function" ? anyHeaders.getSetCookie() : [];
  return { status: res.status, body, setCookie };
}

function asegurar(condicion: unknown, nombre: string, detalle?: string): asserts condicion {
  assert.ok(condicion, detalle ? `${nombre}: ${detalle}` : nombre);
}

async function ejecutar(nombre: string, fn: () => Promise<void>): Promise<boolean> {
  try {
    await fn();
    console.log(`OK  - ${nombre}`);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`FALLO - ${nombre}\n  ${msg}`);
    return false;
  }
}

async function main(): Promise<void> {
  console.log(`BD de pruebas: ${dbName}`);
  console.log("Contrato bajo prueba: POST /api/auth/login (cuenta desactivada)\n");

  const resultados: boolean[] = [];

  await limpiarEstado();
  await crearUsuarioDesactivado();

  let resDesactivadaPasswordCorrecta: ResultadoHttp | undefined;
  let resDesactivadaPasswordIncorrecta: ResultadoHttp | undefined;
  let resInexistente: ResultadoHttp | undefined;

  resultados.push(
    await ejecutar("cuenta desactivada + contraseña correcta -> 403 CUENTA_DESACTIVADA y sin cookie", async () => {
      resDesactivadaPasswordCorrecta = await postLogin(EMAIL_DESACTIVADO, PASSWORD_CONOCIDA);
      asegurar(
        resDesactivadaPasswordCorrecta.status === 403,
        "status 403",
        `recibido ${resDesactivadaPasswordCorrecta.status}`,
      );
      const body = resDesactivadaPasswordCorrecta.body as Record<string, unknown>;
      asegurar(body?.code === "CUENTA_DESACTIVADA", "code CUENTA_DESACTIVADA", `recibido ${String(body?.code)}`);
      asegurar(
        body?.message === "Tu cuenta está desactivada; contacta con la asociación",
        "message desactivada",
        `recibido ${String(body?.message)}`,
      );
      asegurar(
        resDesactivadaPasswordCorrecta.setCookie.length === 0,
        "sin Set-Cookie",
        `recibido ${JSON.stringify(resDesactivadaPasswordCorrecta.setCookie)}`,
      );
    }),
  );

  // Estado limpio para independencia.
  await limpiarEstado();
  await crearUsuarioDesactivado();

  resultados.push(
    await ejecutar(
      "cuenta desactivada + contraseña incorrecta -> 401 CREDENCIALES_NO_VALIDAS (genérico) y sin cookie",
      async () => {
        resDesactivadaPasswordIncorrecta = await postLogin(EMAIL_DESACTIVADO, PASSWORD_INCORRECTA);
        asegurar(
          resDesactivadaPasswordIncorrecta.status === 401,
          "status 401",
          `recibido ${resDesactivadaPasswordIncorrecta.status}`,
        );
        const body = resDesactivadaPasswordIncorrecta.body as Record<string, unknown>;
        asegurar(
          body?.code === "CREDENCIALES_NO_VALIDAS",
          "code CREDENCIALES_NO_VALIDAS",
          `recibido ${String(body?.code)}`,
        );
        asegurar(
          body?.message === "Correo o contraseña incorrectos",
          "message genérico",
          `recibido ${String(body?.message)}`,
        );
        asegurar(
          resDesactivadaPasswordIncorrecta.setCookie.length === 0,
          "sin Set-Cookie",
          `recibido ${JSON.stringify(resDesactivadaPasswordIncorrecta.setCookie)}`,
        );
      },
    ),
  );

  // Comparación: contraseña incorrecta contra cuenta desactivada NO debe revelar estado (igual que cuenta inexistente).
  await limpiarEstado();
  resultados.push(
    await ejecutar(
      "cuenta desactivada+pass incorrecta responde igual que cuenta inexistente (no revela estado)",
      async () => {
        resInexistente = await postLogin(EMAIL_INEXISTENTE, PASSWORD_INCORRECTA);
        // re-ejecutar contra desactivada para comparar en mismo momento/forma
        await limpiarEstado();
        await crearUsuarioDesactivado();
        resDesactivadaPasswordIncorrecta = await postLogin(EMAIL_DESACTIVADO, PASSWORD_INCORRECTA);
        assert.deepStrictEqual(
          {
            status: resDesactivadaPasswordIncorrecta.status,
            body: resDesactivadaPasswordIncorrecta.body,
            setCookie: resDesactivadaPasswordIncorrecta.setCookie,
          },
          { status: resInexistente.status, body: resInexistente.body, setCookie: resInexistente.setCookie },
          "no debe distinguir cuenta desactivada de inexistente cuando la contraseña es incorrecta",
        );
      },
    ),
  );

  const ok = resultados.every(Boolean);
  console.log(`\nResultado: ${resultados.filter(Boolean).length}/${resultados.length} comprobaciones pasaron.`);
  if (!ok) process.exit(1);
}

try {
  await arrancarApp();
  await main();
} finally {
  try {
    await limpiarEstado();
  } catch (e) {
    console.error("Error limpiando BD de pruebas:", e);
  }
  try {
    await pararApp();
  } catch (e) {
    console.error("Error cerrando servidor de prueba:", e);
  }
  try {
    await desconectarBd();
  } catch (e) {
    console.error("Error desconectando BD:", e);
  }
}
