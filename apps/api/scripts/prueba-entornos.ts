import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { nombreBdDesdeUri, problemaDeBd, type Entorno } from "../src/compartido/config/entornos.js";

/**
 * Comprueba la regla entorno <-> base (ADR 0002) y que la configuración de la API la aplica.
 * No necesita MongoDB: la configuración se valida antes de conectar.
 */
const uri = (bd: string) => `mongodb://127.0.0.1:27018/${bd}?replicaSet=rs0`;

// 1) La regla.
const casos: [Entorno, string, "vale" | "no"][] = [
  ["development", "asociaciones_desarrollo", "vale"],
  ["development", "asociaciones_pruebas", "no"],
  ["development", "asociaciones", "no"],
  ["test", "asociaciones_pruebas", "vale"],
  ["test", "asociaciones_pruebas_rs", "vale"],
  ["test", "asociaciones_desarrollo", "no"],
  ["test", "asociaciones", "no"],
  ["production", "asociaciones", "vale"],
  ["production", "asociaciones_desarrollo", "no"],
  ["production", "asociaciones_pruebas", "no"],
  ["production", "asociaciones_pruebas_rs", "no"],
  ["development", "", "no"],
  ["test", "", "no"],
  ["production", "", "no"],
];
for (const [entorno, bd, esperado] of casos) {
  const obtenido = problemaDeBd(entorno, uri(bd)) === undefined ? "vale" : "no";
  assert.equal(obtenido, esperado, `${entorno} con base '${bd}'`);
}

// 2) Formas de dirección.
assert.equal(nombreBdDesdeUri("mongodb://a:27017,b:27017/asociaciones?replicaSet=rs"), "asociaciones");
assert.equal(nombreBdDesdeUri("mongodb+srv://u:clave@cluster.ejemplo/asociaciones"), "asociaciones");
assert.equal(nombreBdDesdeUri("mongodb://127.0.0.1:27018"), "");
assert.equal(nombreBdDesdeUri("esto no es una direccion"), "");

// 3) El mensaje de error no revela credenciales.
const conClave = "mongodb://usuario:clave-secreta@servidor:27017/asociaciones";
assert.doesNotMatch(problemaDeBd("development", conClave) ?? "", /clave-secreta|usuario/);

// 4) La API la aplica: se carga la configuración real en un proceso aparte.
function cargarConfiguracion(variables: Record<string, string>) {
  const entorno: NodeJS.ProcessEnv = { ...process.env };
  delete entorno.NODE_ENV;
  delete entorno.PUBLIC_URL;
  delete entorno.PORT;
  const resultado = spawnSync(
    process.execPath,
    ["--import", "tsx", fileURLToPath(new URL("../src/compartido/config/env.ts", import.meta.url))],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      env: { ...entorno, ...variables },
      encoding: "utf8",
    },
  );
  return { codigo: resultado.status, salida: resultado.stderr };
}

const correcta = cargarConfiguracion({
  NODE_ENV: "development",
  MONGODB_URI: uri("asociaciones_desarrollo"),
});
assert.equal(correcta.codigo, 0, correcta.salida);

const sinEntorno = cargarConfiguracion({ MONGODB_URI: uri("asociaciones_desarrollo") });
assert.equal(sinEntorno.codigo, 1);
assert.match(sinEntorno.salida, /NODE_ENV/);

const cruzada = cargarConfiguracion({ NODE_ENV: "development", MONGODB_URI: uri("asociaciones") });
assert.equal(cruzada.codigo, 1);
assert.match(cruzada.salida, /_desarrollo/);

const httpsSinProduccion = cargarConfiguracion({
  NODE_ENV: "development",
  MONGODB_URI: uri("asociaciones_desarrollo"),
  PUBLIC_URL: "https://asociacion.ejemplo.org",
});
assert.equal(httpsSinProduccion.codigo, 1);
assert.match(httpsSinProduccion.salida, /PUBLIC_URL/);

console.log(`OK: prueba-entornos (${casos.length} combinaciones y 4 arranques de configuración)`);
