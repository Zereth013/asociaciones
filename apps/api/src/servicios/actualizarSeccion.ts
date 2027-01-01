import mongoose from "mongoose";
import { z } from "zod";
import { Seccion, type Seccion as SeccionDoc } from "../models/seccion.js";
import { obtenerHookAntesDeActualizar } from "./borrarSeccion.hooks-test.js";
import { AppError } from "../compartido/errores/index.js";

const DATOS_INVALIDOS = new AppError("DATOS_INVALIDOS", 400, "Datos no válidos para actualizar la sección");
const NO_ENCONTRADA = new AppError("SECCION_NO_ENCONTRADA", 404, "No se encontró la sección");

const esquemaActualizarSeccion = z
  .object({
    nombre: z.string().trim().min(1).max(80).optional(),
    descripcion: z.string().trim().max(500).nullable().optional(),
    activa: z.boolean().optional(),
  })
  .strict()
  .refine((datos) => datos.nombre !== undefined || datos.descripcion !== undefined || datos.activa !== undefined, {
    message: "Debe enviarse al menos un campo",
  });

/**
 * Actualiza campos editables de una sección (nombre, descripcion, activa).
 * No admite orden (D-35), responsableIds ni metadatos internos.
 */
export async function actualizarSeccion(id: string, cuerpo: unknown): Promise<SeccionDoc> {
  if (!mongoose.isValidObjectId(id)) throw NO_ENCONTRADA;

  const validacion = esquemaActualizarSeccion.safeParse(cuerpo);
  if (!validacion.success) throw DATOS_INVALIDOS;

  const cambios: Partial<Pick<SeccionDoc, "nombre" | "descripcion" | "activa">> = {};
  if (validacion.data.nombre !== undefined) cambios.nombre = validacion.data.nombre;
  if (validacion.data.descripcion !== undefined) {
    cambios.descripcion = validacion.data.descripcion;
  }
  if (validacion.data.activa !== undefined) cambios.activa = validacion.data.activa;

  const hook = obtenerHookAntesDeActualizar();
  if (hook) await hook();

  const actualizada = await Seccion.findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(id) },
    { $set: cambios },
    // MEJORA 15: Mongoose avisa de que `new` está obsoleto. Ahora se escribe returnDocument: "after".
    { new: true, runValidators: true },
  ).lean();

  if (!actualizada) throw NO_ENCONTRADA;
  return actualizada;
}
