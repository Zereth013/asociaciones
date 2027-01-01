import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../compartido/errores/index.js";
import { AsignacionSeccion } from "../../models/asignacionSeccion.js";
import { Seccion } from "../../models/seccion.js";
import { Socio } from "../../models/socio.js";
import { obtenerSocio } from "./obtenerSocio.js";

const esquema = z.strictObject({
  seccionId: z.string().refine((id) => mongoose.isValidObjectId(id)),
  fecha: z.iso.date(),
});

export async function cambiarSeccion(id: string, cuerpo: unknown) {
  const datos = esquema.safeParse(cuerpo);
  if (!datos.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "Revisa la sección y la fecha");
  }
  const { seccionId } = datos.data;
  const fecha = new Date(datos.data.fecha);
  await obtenerSocio(id);

  await mongoose.connection.transaction(async (session) => {
    // Escribir en el socio y en la sección hace que dos operaciones simultáneas choquen.
    const ahora = { $set: { updatedAt: new Date() } };
    const socio = await Socio.findOneAndUpdate({ _id: id, estado: { $ne: "baja" } }, ahora, { session });
    if (!socio) {
      throw new AppError("SOCIO_NO_DISPONIBLE", 409, "El asociado está de baja");
    }
    const seccion = await Seccion.findOneAndUpdate({ _id: seccionId, activa: true }, ahora, { session });
    if (!seccion) {
      throw new AppError("SECCION_NO_ENCONTRADA", 404, "No se encontró la sección");
    }

    // 1. Cerrar la sección actual
    const anterior = await AsignacionSeccion.findOneAndUpdate(
      { socioId: id, fechaFin: null, seccionId: { $ne: seccionId }, fechaInicio: { $lte: fecha } },
      { $set: { fechaFin: fecha } },
      { session },
    );
    if (!anterior) {
      throw new AppError("CAMBIO_NO_VALIDO", 400, "Elige otra sección y una fecha no anterior a la de entrada");
    }

    // 2. Abrir la nueva
    await AsignacionSeccion.create([{ socioId: id, seccionId, fechaInicio: fecha }], { session });
  });

  return obtenerSocio(id);
}
