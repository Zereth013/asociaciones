import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../compartido/errores/index.js";
import { AsignacionSeccion } from "../../models/asignacionSeccion.js";
import { Seccion } from "../../models/seccion.js";
import { Socio } from "../../models/socio.js";
import { obtenerSocio } from "./obtenerSocio.js";

const esquema = z.strictObject({
  nombre: z.string().trim().min(1).max(80),
  apellidos: z.string().trim().min(1).max(120),
  funcion: z.enum(["educando", "scouter"]),
  fechaAlta: z.iso.date(),
  seccionId: z.string().refine((id) => mongoose.isValidObjectId(id)),
});

export async function crearSocio(cuerpo: unknown) {
  const datos = esquema.safeParse(cuerpo);
  if (!datos.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "Revisa los datos del asociado");
  }
  const { seccionId, ...persona } = datos.data;

  const id = await mongoose.connection.transaction(async (session) => {
    // Escribir en la sección hace que esta alta y un borrado simultáneo choquen (D-36).
    const seccion = await Seccion.findOneAndUpdate(
      { _id: seccionId, activa: true },
      { $set: { updatedAt: new Date() } },
      { session },
    );
    if (!seccion) {
      throw new AppError("SECCION_NO_ENCONTRADA", 404, "No se encontró la sección");
    }

    const [socio] = await Socio.create([persona], { session });
    await AsignacionSeccion.create(
      [{ socioId: socio._id, seccionId, fechaInicio: persona.fechaAlta }],
      { session },
    );
    return socio._id;
  });

  return obtenerSocio(String(id));
}