import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import type { Server } from "node:http";
import { conectarBdPruebas, desconectarBd, limpiarColecciones } from "./_db-pruebas.js";
import { Usuario } from "../src/models/usuario.js";

/**
 * Integración (BD real): POST /api/auth/login - credenciales y cuenta desactivada.
 * Requiere MONGODB_URI apuntando a una BD cuyo nombre termine en "_pruebas".
 * Arranca un listener HTTP real en un puerto efímero y ejecuta las peticiones con fetch.
 */
const { dbName } = await conectarBdPruebas();

const PASSWORD_CONOCIDA = randomBytes(24).toString("base64url");
const PASSWORD_INCORRECTA = randomBytes(24).toString("base64url");
const EMAIL_EXISTENTE = `login-${randomBytes(4).toString("hex")}@ejemplo.com`;
const EMAIL_INEXISTENTE = `nadie-${randomBytes(4).toString("hex")}@ejemplo.com`;
const EMAIL_DESACTIVADO = `desactivado-${randomBytes(4).toString("hex")}@ejemplo.com`;

type ResultadoHttp = {
  status: number;
  body: unknown;
  setCookie: string[];
};

let server: Server | undefined;
let baseUrl = "";

async function arrancarApp(): Promise<void> {
  // Import dinámico: el módulo debe existir (app.ts). La ruta /api/auth/login
  // puede no estar montada todavía; en ese caso el test fallará (lo esperado).
  const { app } = await import("../src/app.js");
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server!.address();
  if (!addr || typeof addr === "string") throw new Error("No se pudo obtener el puerto del servidor de prueba");
  baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`Servidor HTTP real del test: ${baseUrl}`);
}

async function pararApp(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server!.close((err) => (err ? reject(err) : resolve())));
}

async function limpiarEstado(): Promise<void> {
  // Solo colecciones usadas por este test. La guarda de BD de pruebas vive en el helper.
  await limpiarColecciones("usuarios", "tutores", "socios");
}

async function crearUsuarioConPasswordConocida(email: string, activo: boolean): Promise<void> {
  // Hash real (Argon2id), el mismo algoritmo que usa la app. No se escribe un hash a mano.
  const passwordHash = await argon2.hash(PASSWORD_CONOCIDA, { type: argon2.argon2id });
  await Usuario.create({
    email,
    passwordHash,
    rol: "familia",
    activo,
  });
}

async function postLogin(email: string, password: string): Promise<ResultadoHttp> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = (await res.json().catch(() => null)) as unknown;
  const setCookie = res.headers.getSetCookie();
  return { status: res.status, body, setCookie };
}

function asegurar(condicion: unknown, nombre: string, detalle?: string): asserts condicion {
  assert.ok(condicion, detalle ? `${nombre}: ${detalle}` : nombre);
}

function asegurarErrorLogin(
  resultado: ResultadoHttp,
  status: number,
  code: string,
  message: string,
  caso: string,
): void {
  asegurar(resultado.status === status, `status ${status} (${caso})`, `recibido ${resultado.status}`);
  asegurar(typeof resultado.body === "object" && resultado.body !== null, `body objeto (${caso})`);
  const body = resultado.body as Record<string, unknown>;
  asegurar(body.code === code, `code ${code} (${caso})`, `recibido ${String(body.code)}`);
  asegurar(body.message === message, `message esperado (${caso})`, `recibido ${String(body.message)}`);
  asegurar(
    resultado.setCookie.length === 0,
    `sin Set-Cookie (${caso})`,
    `recibido ${JSON.stringify(resultado.setCookie)}`,
  );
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
  console.log("Contrato bajo prueba: POST /api/auth/login (cinco comprobaciones HTTP)\n");

  const resultados: boolean[] = [];

  await limpiarEstado();
  await crearUsuarioConPasswordConocida(EMAIL_EXISTENTE, true);

  let resCuentaInexistente: ResultadoHttp | undefined;
  let resPasswordIncorrecta: ResultadoHttp | undefined;
  let resDesactivadaPasswordIncorrecta: ResultadoHttp | undefined;

  resultados.push(
    await ejecutar("cuenta inexistente -> 401 genérico y sin cookie", async () => {
      resCuentaInexistente = await postLogin(EMAIL_INEXISTENTE, PASSWORD_INCORRECTA);
      asegurarErrorLogin(
        resCuentaInexistente,
        401,
        "CREDENCIALES_NO_VALIDAS",
        "Correo o contraseña incorrectos",
        "cuenta inexistente",
      );
    }),
  );

  await limpiarEstado();
  await crearUsuarioConPasswordConocida(EMAIL_EXISTENTE, true);

  resultados.push(
    await ejecutar("cuenta existente + contraseña incorrecta -> 401 genérico y sin cookie", async () => {
      resPasswordIncorrecta = await postLogin(EMAIL_EXISTENTE, PASSWORD_INCORRECTA);
      asegurarErrorLogin(
        resPasswordIncorrecta,
        401,
        "CREDENCIALES_NO_VALIDAS",
        "Correo o contraseña incorrectos",
        "password incorrecta",
      );
    }),
  );

  resultados.push(
    await ejecutar("cuenta inexistente y contraseña incorrecta responden idéntico", async () => {
      asegurar(
        resCuentaInexistente !== undefined && resPasswordIncorrecta !== undefined,
        "ambas respuestas HTTP disponibles",
      );
      assert.deepStrictEqual(
        resCuentaInexistente,
        resPasswordIncorrecta,
        "las respuestas deben ser idénticas (no filtrar existencia de cuenta)",
      );
    }),
  );

  await limpiarEstado();
  await crearUsuarioConPasswordConocida(EMAIL_DESACTIVADO, false);

  resultados.push(
    await ejecutar("cuenta desactivada + contraseña correcta -> 403 CUENTA_DESACTIVADA y sin cookie", async () => {
      const resultado = await postLogin(EMAIL_DESACTIVADO, PASSWORD_CONOCIDA);
      asegurarErrorLogin(
        resultado,
        403,
        "CUENTA_DESACTIVADA",
        "Tu cuenta está desactivada; contacta con la asociación",
        "cuenta desactivada",
      );
    }),
  );

  await limpiarEstado();
  await crearUsuarioConPasswordConocida(EMAIL_DESACTIVADO, false);

  resultados.push(
    await ejecutar(
      "cuenta desactivada + contraseña incorrecta -> 401 genérico, sin cookie e idéntico a inexistente",
      async () => {
        resDesactivadaPasswordIncorrecta = await postLogin(EMAIL_DESACTIVADO, PASSWORD_INCORRECTA);
        asegurarErrorLogin(
          resDesactivadaPasswordIncorrecta,
          401,
          "CREDENCIALES_NO_VALIDAS",
          "Correo o contraseña incorrectos",
          "cuenta desactivada con password incorrecta",
        );
        asegurar(resCuentaInexistente !== undefined, "respuesta de cuenta inexistente disponible");
        assert.deepStrictEqual(
          resDesactivadaPasswordIncorrecta,
          resCuentaInexistente,
          "no debe distinguir cuenta desactivada de inexistente cuando la contraseña es incorrecta",
        );
      },
    ),
  );

  const ok = resultados.every(Boolean);
  const total = resultados.length;
  const pasaron = resultados.filter(Boolean).length;
  console.log(`\nResultado: ${pasaron}/${total} comprobaciones pasaron.`);
  if (!ok) {
    process.exitCode = 1;
  }
}

try {
  await arrancarApp();
  await main();
} finally {
  // Limpieza y desconexión aunque falle una aserción/import.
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
