import { Socio } from "../../models/socio.js";

export async function listarSocios() {
  return Socio.find({ estado: { $ne: "baja" } })
    .select("nombre apellidos funcion estado ")
    .sort({ apellidos: 1, nombre: 1 })
    .lean();
}
