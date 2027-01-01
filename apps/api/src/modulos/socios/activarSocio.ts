import { AppError } from "../../compartido/errores/AppError.js";
import { Socio } from "../../models/socio.js";
import { obtenerSocio } from "./obtenerSocio.js";

export async function activarSocio(id: string) {
  await obtenerSocio(id);

  const socio = await Socio.findOneAndUpdate({ _id: id, estado: "prueba" }, { $set: { estado: "activo" } });
  if (!socio) {
    throw new AppError("SOCIO_NO_DISPONIBLE", 409, "El asociado no está en prueba");
  }
  return obtenerSocio(id);
}
