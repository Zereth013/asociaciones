import { AsignacionSeccion } from "../../models/asignacionSeccion.js";
import { Seccion } from "../../models/seccion.js";
import { Socio } from "../../models/socio.js";

export async function listarSocios(conBajas: boolean) {
  const socios = await Socio.find(conBajas ? {} : { estado: { $ne: "baja" } })
    .select("nombre apellidos funcion estado ")
    .sort({ apellidos: 1, nombre: 1 })
    .collation({ locale: "es" })
    .lean();
  const asignaciones = await AsignacionSeccion.find({ fechaFin: null }).lean();
  const secciones = await Seccion.find().lean();

  return socios.map((socio) => {
    const asignacion = asignaciones.find((a) => a.socioId.equals(socio._id));
    const seccion = secciones.find((s) => s._id.equals(asignacion?.seccionId));
    return { ...socio, seccion: seccion?.nombre ?? null };
  });
}
