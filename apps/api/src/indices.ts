// Política de índices: se crean los que faltan y NUNCA se borra ninguno automáticamente.
import type { Model, mongo } from "mongoose";

/** Desactiva la creación automática de Mongoose: los índices solo se gestionan aquí. */
export const OPCIONES_CONEXION = { autoIndex: false, autoCreate: false } as const;

/** "crear" añade los que faltan. "exigir" no toca la base y falla si falta alguno. */
export type ModoIndices = "crear" | "exigir";

export interface IndiceFaltante {
  coleccion: string;
  nombre: string;
  crear: () => Promise<unknown>;
}

export interface IndiceSobrante {
  coleccion: string;
  nombre: string;
}

// Solo lo que se usa aquí: así valen modelos de cualquier tipo de documento.
export type ModeloConIndices = Pick<Model<unknown>, "collection" | "diffIndexes">;

export class ErrorIndices extends Error {
  override name = "ErrorIndices";
}

export async function compararIndices(modelos: ModeloConIndices[]) {
  const faltan: IndiceFaltante[] = [];
  const sobran: IndiceSobrante[] = [];

  for (const modelo of modelos) {
    const coleccion = modelo.collection.collectionName;
    // Mongoose compara por definición (campos y condiciones), no por nombre: un
    // índice equivalente con otro nombre no cuenta como faltante.
    const { toCreate, toDrop } = await modelo.diffIndexes({ indexOptionsToCreate: true });
    for (const [claves, opciones] of toCreate as [mongo.IndexSpecification, mongo.CreateIndexesOptions?][]) {
      faltan.push({
        coleccion,
        nombre: String(opciones?.name ?? JSON.stringify(claves)),
        crear: () => modelo.collection.createIndex(claves, opciones),
      });
    }
    for (const nombre of toDrop) sobran.push({ coleccion, nombre: String(nombre) });
  }

  return { faltan, sobran };
}

// Solo el tipo de error: el mensaje de MongoDB incluye el valor repetido (p. ej. un correo).
function explicarFallo(err: unknown): string {
  const codigo = (err as { codeName?: string }).codeName ?? "error desconocido";
  if (codigo === "DuplicateKey") return "DuplicateKey: hay datos repetidos, corrígelos antes.";
  if (codigo === "IndexOptionsConflict" || codigo === "IndexKeySpecsConflict") {
    return `${codigo}: existe un índice incompatible. Revísalo y bórralo por su nombre con db:indices.`;
  }
  return codigo;
}

export async function prepararIndices(modelos: ModeloConIndices[], modo: ModoIndices): Promise<void> {
  const { faltan, sobran } = await compararIndices(modelos);

  for (const { coleccion, nombre } of sobran) {
    console.warn(`Índice que no coincide con ningún modelo: ${coleccion}.${nombre} (no se borra)`);
  }

  if (modo === "exigir" && faltan.length > 0) {
    const lista = faltan.map((f) => `${f.coleccion}.${f.nombre}`).join(", ");
    throw new ErrorIndices(`Faltan índices: ${lista}. Créalos con db:indices --crear antes de arrancar.`);
  }

  for (const indice of faltan) {
    try {
      await indice.crear();
    } catch (err) {
      throw new ErrorIndices(
        `No se pudo crear el índice ${indice.coleccion}.${indice.nombre}. ${explicarFallo(err)}`,
      );
    }
  }
}
