import { AsignacionSeccion } from "../../models/asignacionSeccion.js";
import { Seccion } from "../../models/seccion.js";
import { Socio } from "../../models/socio.js";

export async function listarSocios() {
  const socios = await Socio.find({ estado: { $ne: "baja" } })
    .select("nombre apellidos funcion estado ")
    // MEJORA 2: «Álvarez» sale después de «Zapata». Falta indicar a MongoDB que ordene en español (collation).
    .sort({ apellidos: 1, nombre: 1 })
    .lean();
  const asignaciones = await AsignacionSeccion.find({ fechaFin: null }).lean();
  const secciones = await Seccion.find().lean();

  return socios.map((socio) => {
    const asignacion = asignaciones.find((a) => a.socioId.equals(socio._id));
    const seccion = secciones.find((s) => s._id.equals(asignacion?.seccionId));
    return { ...socio, seccion: seccion?.nombre ?? null };
  });
}
