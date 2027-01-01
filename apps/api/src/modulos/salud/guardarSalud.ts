import { z } from "zod";
import { AppError } from "../../compartido/errores/index.js";
import { DatosSalud } from "../../models/datosSalud.js";
import { obtenerSalud } from "./obtenerSalud.js";

const texto = z.string().trim().max(1000);
const esquema = z.strictObject({
  alergiasAlimentarias: texto,
  otrasAlergias: texto,
  informacionMedica: texto,
  medicacion: texto,
});

export async function guardarSalud(socioId: string, cuerpo: unknown, usuarioId: string) {
  const datos = esquema.safeParse(cuerpo);
  if (!datos.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "Revisa los datos de salud");
  }

  await obtenerSalud(socioId);
  await DatosSalud.updateOne({ socioId }, { $set: { ...datos.data, actualizadoPor: usuarioId } }, { upsert: true });
  return obtenerSalud(socioId);
}
