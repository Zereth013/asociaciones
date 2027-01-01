import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../compartido/errores/index.js";
import { AsignacionSeccion } from "../../models/asignacionSeccion.js";
import { Socio } from "../../models/socio.js";
import { obtenerSocio } from "./obtenerSocio.js";
import { Usuario } from "../../models/usuario.js";

const esquema = z.strictObject({ fechaBaja: z.iso.date() });

export async function darDeBaja(id: string, cuerpo: unknown) {
  const datos = esquema.safeParse(cuerpo);
  if (!datos.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "Revisa la fecha de baja");
  }
  const fechaBaja = new Date(datos.data.fechaBaja);
  await obtenerSocio(id);

  await mongoose.connection.transaction(async (session) => {
    const socio = await Socio.findOneAndUpdate(
      // distinto de baja, para que no se pueda dar de baja dos veces
      { _id: id, estado: { $ne: "baja" } },
      { $set: { estado: "baja" } },
      { session },
    );
    if (!socio) {
      throw new AppError("SOCIO_NO_DISPONIBLE", 409, "El asociado ya está de baja");
    }

    const asignacion = await AsignacionSeccion.findOneAndUpdate(
      // menor o igual que la fecha de baja, para que no se pueda dar de baja antes de entrar en la sección
      { socioId: id, fechaFin: null, fechaInicio: { $lte: fechaBaja } },
      { $set: { fechaFin: fechaBaja } },
      { session },
    );
    if (!asignacion) {
      throw new AppError("FECHA_NO_VALIDA", 400, "La baja no puede ser anterior a la entrada en la sección");
    }

    if (socio.usuarioId) {
      await Usuario.updateOne({ _id: socio.usuarioId }, { $set: { activo: false } }, { session });
    }
  });

  return obtenerSocio(id);
}
