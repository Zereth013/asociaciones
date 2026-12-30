import { Seccion } from "../../models/seccion.js";

export async function listarSecciones() {
  return Seccion.find({ activa: true }).select("nombre").sort({ orden: 1 }).lean();
}
