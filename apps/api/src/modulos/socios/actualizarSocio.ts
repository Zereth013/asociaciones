import { z } from "zod";
// MEJORA 16 (limpieza): importar de "errores/index.js", como en obtenerSocio.ts.
import { AppError } from "../../compartido/errores/AppError.js";
import { Socio } from "../../models/socio.js";
import { obtenerSocio } from "./obtenerSocio.js";

const esquema = z
  .strictObject({
    nombre: z.string().trim().min(1).max(80),
    apellidos: z.string().trim().min(1).max(120),
    funcion: z.enum(["educando", "scouter"]),
  })
  // MEJORA 8: un cuerpo vacío {} responde 200 sin cambiar nada. En actualizarSeccion.ts está resuelto con .refine().
  .partial();

export async function actualizarSocio(id: string, cuerpo: unknown) {
  const datos = esquema.safeParse(cuerpo);
  if (!datos.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "Revisa los datos del asociado");
  }

  await obtenerSocio(id);
  await Socio.updateOne({ _id: id }, { $set: datos.data });
  return obtenerSocio(id);
}
