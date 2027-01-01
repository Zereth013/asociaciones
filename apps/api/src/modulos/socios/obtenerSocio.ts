import mongoose from "mongoose";
import { AppError } from "../../compartido/errores/index.js";
import { AsignacionSeccion } from "../../models/asignacionSeccion.js";
import { Seccion } from "../../models/seccion.js";
import { Socio } from "../../models/socio.js";

export async function obtenerSocio(id: string) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError("SOCIO_NO_ENCONTRADO", 404, "No se encontró al asociado");
  }
  const socio = await Socio.findById(id)
    .select("nombre apellidos funcion estado fechaAlta fechaNacimiento numeroAsde dni email telefonos")
    .select("direccion codigoPostal municipio tallaCamiseta bonoTransporte observaciones usuarioId")
    .lean();

  if (!socio) {
    throw new AppError("SOCIO_NO_ENCONTRADO", 404, "No se encontró al asociado");
  }
  const asignaciones = await AsignacionSeccion.find({ socioId: socio._id }).sort({ fechaInicio: -1, _id: -1 }).lean();
  const secciones = await Seccion.find().lean();
  const historial = asignaciones.map((asignacion) => {
    const seccion = secciones.find((s) => s._id.equals(asignacion.seccionId));
    return {
      seccion: seccion?.nombre ?? null,
      fechaInicio: asignacion.fechaInicio,
      fechaFin: asignacion.fechaFin ?? null,
    };
  });

  return { ...socio, historial };
}
