import { DatosSalud } from "../../models/datosSalud.js";
import { obtenerSocio } from "../socios/index.js";

export async function obtenerSalud(socioId: string) {
  await obtenerSocio(socioId);

  return DatosSalud.findOne({ socioId })
    .select("-_id alergiasAlimentarias otrasAlergias informacionMedica medicacion updatedAt")
    .lean();
}
