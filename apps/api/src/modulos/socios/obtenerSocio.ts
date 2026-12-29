import mongoose from "mongoose";
import { AppError } from "../../compartido/errores/AppError.js";
import { Socio } from "../../models/socio.js";

export async function obtenerSocio(id: string) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError("SOCIO_NO_ENCONTRADO", 404, "No se encontro al asociado");
  }
  const socio = await Socio.findById(id).select("nombre apellidos funcion estado fechaAlta").lean();

  if (!socio) {
    throw new AppError("SOCIO_NO_ENCONTRADO", 404, "No se encontro al asociado");
  }

  return socio;
}
