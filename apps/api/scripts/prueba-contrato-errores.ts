import assert from "node:assert/strict";
import type { Server } from "node:http";
import { AppError } from "../src/compartido/errores/index.js";
import { manejadorErrores } from "../src/compartido/http/index.js";
import { crearAppPruebas } from "./_app-pruebas.js";

/**
 * Contrato de errores: toda respuesta de error es JSON `{code, message}` y no
 * revela detalles internos. No necesita MongoDB: ningún caso llega a la base.
 */
const app = crearAppPruebas((pruebas) => {
  pruebas.get("/api/prueba-error-negocio", () => {
    throw new AppError("PRUEBA_NEGOCIO", 409, "Mensaje para el cliente");
  });
  pruebas.get("/api/prueba-error-inesperado", async () => {
    await Promise.resolve();
    throw new Error("detalle-interno-que-no-debe-salir");
  });
  // Solo para las rutas de arriba: los errores de la API real los trata la propia API.
  pruebas.use(manejadorErrores);
});

const server = await new Promise<Server>((resolve) => {
  const escuchando: Server = app.listen(0, "127.0.0.1", () => resolve(escuchando));
});
const direccion = server.address();
assert.ok(direccion && typeof direccion !== "string", "puerto del servidor de prueba");
const baseUrl = `http://127.0.0.1:${direccion.port}`;

async function comprobar(ruta: string, estado: number, cuerpo: object, opciones?: RequestInit): Promise<void> {
  const respuesta = await fetch(baseUrl + ruta, opciones);
  const texto = await respuesta.text();
  assert.equal(respuesta.status, estado, `${ruta}: estado`);
  assert.match(respuesta.headers.get("content-type") ?? "", /^application\/json/, `${ruta}: tipo`);
  assert.deepStrictEqual(JSON.parse(texto), cuerpo, `${ruta}: cuerpo`);
  console.log(`OK - ${opciones?.method ?? "GET"} ${ruta} -> ${estado}`);
}

function enviarJson(body: string): RequestInit {
  return { method: "POST", headers: { "content-type": "application/json" }, body };
}

const NO_EXISTE = { code: "RUTA_NO_ENCONTRADA", message: "La ruta no existe" };
const NO_VALIDOS = { code: "DATOS_INVALIDOS", message: "Datos de entrada no válidos" };

try {
  await comprobar("/no-existe", 404, NO_EXISTE);
  await comprobar("/api/no-existe", 404, NO_EXISTE);
  // Una ruta que existe, pero no con ese método.
  await comprobar("/api/auth/login", 404, NO_EXISTE);

  await comprobar("/api/auth/login", 400, NO_VALIDOS, enviarJson("{mal formado"));
  await comprobar("/api/auth/login", 413, NO_VALIDOS, enviarJson(JSON.stringify({ relleno: "x".repeat(200_000) })));
  await comprobar("/api/secciones/%E0%A4%A", 400, NO_VALIDOS, { method: "DELETE" });

  await comprobar("/api/prueba-error-negocio", 409, { code: "PRUEBA_NEGOCIO", message: "Mensaje para el cliente" });
  await comprobar("/api/prueba-error-inesperado", 500, { code: "ERROR_INTERNO", message: "Error interno" });
} catch (err) {
  console.error(`FALLO - contrato de errores\n${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
  process.exitCode = 1;
} finally {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
}
