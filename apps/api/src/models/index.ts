// Registro explícito de modelos: importarlos aquí los da de alta en Mongoose.
// Un modelo que no esté en MODELOS no tendrá sus índices.
import type { Model } from "mongoose";
import { prepararIndices, type ModoIndices } from "../indices.js";
import { Actividad } from "./actividad.js";
import { AsignacionSeccion } from "./asignacionSeccion.js";
import { Invitacion } from "./invitacion.js";
import { Seccion } from "./seccion.js";
import { Sesion } from "./sesiones.js";
import { Socio } from "./socio.js";
import { Tutor } from "./tutor.js";
import { Usuario } from "./usuario.js";

export const MODELOS: Model<any>[] = [
  Actividad,
  AsignacionSeccion,
  Invitacion,
  Seccion,
  Sesion,
  Socio,
  Tutor,
  Usuario,
];

export async function inicializarModelos(modo: ModoIndices = "crear"): Promise<void> {
  await prepararIndices(MODELOS, modo);
}
