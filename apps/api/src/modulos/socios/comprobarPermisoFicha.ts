import type { Types } from "mongoose";
import { AppError } from "../../compartido/errores/index.js";
import { AsignacionSeccion } from "../../models/asignacionSeccion.js";
import { Socio } from "../../models/socio.js";
import type { AutenticacionSesion } from "../../types/autenticacion.js";

const sinPermiso = () => new AppError("SIN_PERMISO", 403, "No tienes permiso para ver esta ficha");

export async function comprobarPermisoFicha(
  usuario: AutenticacionSesion | undefined,
  ficha: { _id: Types.ObjectId; funcion: string },
) {
  if (!usuario) throw sinPermiso();
  if (usuario.rol === "admin") return;

  // La ficha de quien pregunta.
  const scouter = await Socio.findOne({ usuarioId: usuario._id, funcion: "scouter" }).lean();
  if (!scouter) throw sinPermiso();
  if (scouter._id.equals(ficha._id)) return;
  if (ficha.funcion !== "educando") throw sinPermiso();

  const suya = await AsignacionSeccion.findOne({ socioId: scouter._id, fechaFin: null }).lean();
  const delOtro = await AsignacionSeccion.findOne({ socioId: ficha._id, fechaFin: null }).lean();
  if (!suya || !delOtro || !suya.seccionId.equals(delOtro.seccionId)) throw sinPermiso();
}
