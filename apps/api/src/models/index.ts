// Registro explícito de modelos: importarlos aquí los da de alta en Mongoose.
// `init()` crea y espera los índices declarados en cada esquema.
import { AsignacionSeccion } from "./asignacionSeccion.js";
import { Invitacion } from "./invitacion.js";
import { Seccion } from "./seccion.js";
import { Sesion } from "./sesiones.js";
import { Socio } from "./socio.js";
import { Tutor } from "./tutor.js";
import { Usuario } from "./usuario.js";

export async function inicializarModelos(): Promise<void> {
  await Promise.all([
    AsignacionSeccion.init(),
    Invitacion.init(),
    Seccion.init(),
    Sesion.init(),
    Socio.init(),
    Tutor.init(),
    Usuario.init(),
  ]);
}
