import mongoose from "mongoose";
import { esBdDe, nombreBdDesdeUri } from "../src/compartido/config/entornos.js";
import { OPCIONES_CONEXION } from "../src/compartido/db/indices.js";
import { inicializarModelos } from "../src/models/index.js";

export interface BdPruebas {
  db: mongoose.mongo.Db;
  dbName: string;
}

function assertBdPruebas(dbName: string, origen: string): void {
  if (!esBdDe("test", dbName)) {
    throw new Error(`Negado (${origen}): la BD '${dbName}' no es de pruebas (el nombre debe terminar en _pruebas)`);
  }
}

/**
 * Conecta a MongoDB y valida que sea una BD de pruebas.
 * Guarda: la URI es obligatoria y el nombre de BD debe identificarla como de pruebas
 * (p. ej. `asociaciones_pruebas` o `asociaciones_pruebas_rs`).
 * Así se evita borrar datos reales por apuntar a la URI equivocada.
 */
export async function conectarBdPruebas(): Promise<BdPruebas> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "Define MONGODB_URI (BD de prueba). Ej: mongodb://127.0.0.1:27019/asociaciones_pruebas?replicaSet=rs-pruebas",
    );
  }

  // Validar el nombre ANTES de conectar/operar.
  const dbName = nombreBdDesdeUri(uri);
  assertBdPruebas(dbName, "URI");

  // 5 s en lugar de los 30 por defecto: sin MongoDB, fallar pronto.
  await mongoose.connect(uri, { ...OPCIONES_CONEXION, serverSelectionTimeoutMS: 5_000 });
  const db = mongoose.connection.db;
  if (!db) throw new Error("Sin conexión a BD");

  // Doble comprobación sobre la conexión real.
  assertBdPruebas(mongoose.connection.name, "conexión");

  // Los índices únicos deben existir antes de que la prueba escriba.
  await inicializarModelos();

  return { db, dbName: mongoose.connection.name };
}

/** Vacía colecciones indicadas. Solo usar tras conectarBdPruebas(). */
export async function limpiarColecciones(...nombres: string[]): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Sin conexión a BD");
  // Defensa en profundidad: revalidar el nombre real antes de borrar.
  assertBdPruebas(mongoose.connection.name, "limpieza");
  for (const nombre of nombres) {
    // deleteMany({}) vacía sin tirar la colección/índices; más seguro que dropDatabase().
    await db.collection(nombre).deleteMany({});
  }
}

/**
 * Reinicia el estado de la BD de pruebas SIN dropDatabase().
 * Borra documentos de todas las colecciones (excepto system.*) y asegura índices.
 * Usar SOLO tras la guarda de nombre de BD de pruebas.
 */
export async function reiniciarBdPruebas(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Sin conexión a BD");
  assertBdPruebas(mongoose.connection.name, "reinicio");

  // Defensa en profundidad: nunca dropDatabase(); vaciamos por colección.
  const colecciones = await db.collections();
  for (const col of colecciones) {
    if (col.collectionName.startsWith("system.")) continue;
    await col.deleteMany({});
  }
  await inicializarModelos();
}

export async function desconectarBd(): Promise<void> {
  await mongoose.disconnect();
}
