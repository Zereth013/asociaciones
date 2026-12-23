/**
 * Revisa y gestiona los índices de la base configurada en MONGODB_URI.
 *
 *   npm run db:indices                               muestra las diferencias (no cambia nada)
 *   npm run db:indices -- --crear                    crea los que faltan
 *   npm run db:indices -- --borrar coleccion.nombre  borra UNO, por su nombre
 *
 * En un servidor sin tsx: `node dist/herramientas/indices.js` con las mismas opciones.
 */
import mongoose from "mongoose";
import { env } from "../compartido/config/env.js";
import { compararIndices, ErrorIndices, OPCIONES_CONEXION, prepararIndices } from "../compartido/db/indices.js";
import { MODELOS } from "../models/index.js";

const [opcion, objetivo] = process.argv.slice(2);
const USO = "Opciones: (ninguna), --crear, --borrar coleccion.nombre";

async function mostrar(): Promise<void> {
  const { faltan, sobran } = await compararIndices(MODELOS);
  console.log(`Base: ${mongoose.connection.name}`);
  for (const f of faltan) console.log(`  falta: ${f.coleccion}.${f.nombre}`);
  for (const s of sobran) console.log(`  no coincide con ningún modelo: ${s.coleccion}.${s.nombre}`);
  if (faltan.length === 0 && sobran.length === 0) console.log("  los índices coinciden con los modelos");
}

async function borrar(referencia: string): Promise<void> {
  const [coleccion, nombre] = referencia.split(".");
  if (!coleccion || !nombre || nombre === "_id_") {
    throw new ErrorIndices("Indica coleccion.nombre. El índice _id_ no se puede borrar.");
  }
  const db = mongoose.connection.db;
  if (!db) throw new Error("Sin conexión a BD");
  await db.collection(coleccion).dropIndex(nombre);
  console.log(`Borrado: ${coleccion}.${nombre}`);
}

const opcionValida = opcion === undefined || opcion === "--crear" || (opcion === "--borrar" && Boolean(objetivo));

if (!opcionValida) {
  console.error(USO);
  process.exitCode = 1;
} else {
  try {
    await mongoose.connect(env.MONGODB_URI, { ...OPCIONES_CONEXION, serverSelectionTimeoutMS: 5_000 });
    if (opcion === "--crear") await prepararIndices(MODELOS, "crear");
    if (opcion === "--borrar") await borrar(objetivo);
    await mostrar();
  } catch (err) {
    // Solo el mensaje: un error de MongoDB completo puede incluir datos.
    const detalle = err instanceof ErrorIndices ? err.message : (err as { codeName?: string }).codeName;
    console.error(detalle ?? (err instanceof Error ? err.name : String(err)));
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
