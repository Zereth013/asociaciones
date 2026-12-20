import mongoose, { type ClientSession, type Types } from "mongoose";
import { Seccion } from "../models/seccion.js";
import { AppError } from "./reclamarInvitacion.js";

const CON_HISTORIAL = new AppError(
  "SECCION_CON_HISTORIAL",
  409,
  "La sección tiene historial y no se puede borrar. Desactívala en su lugar.",
);
const NO_ENCONTRADA = new AppError(
  "SECCION_NO_ENCONTRADA",
  404,
  "No se encontró la sección",
);

type HookAntesDeBorrar = (seccionId: Types.ObjectId) => Promise<void>;
let hookAntesDeBorrar: HookAntesDeBorrar | undefined;

/** Solo para pruebas de concurrencia deterministas: pausa entre guarda y borrado. */
export function establecerHookAntesDeBorrar(hook?: HookAntesDeBorrar): void {
  hookAntesDeBorrar = hook;
}

/**
 * Comprueba si la sección tiene referencias en asignaciones, auditoría,
 * actividades o inscripciones dentro de la misma sesión transaccional (D-36).
 */
export async function tieneReferencias(
  seccionId: Types.ObjectId,
  session: ClientSession,
): Promise<boolean> {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Sin conexión a BD");

  if (await db.collection("asignaciones_seccion").findOne({ seccionId }, { session })) {
    return true;
  }

  if (
    await db.collection("auditoria_seccion").findOne(
      { $or: [{ seccionOrigenId: seccionId }, { seccionDestinoId: seccionId }] },
      { session },
    )
  ) {
    return true;
  }

  const actividades = await db
    .collection("actividades")
    .find({ secciones: seccionId }, { projection: { _id: 1 }, session })
    .toArray();
  const actividadIds = actividades.map((actividad) => actividad._id);
  const hayInscripciones =
    actividadIds.length > 0 &&
    Boolean(
      await db
        .collection("inscripciones")
        .findOne({ actividadId: { $in: actividadIds } }, { session }),
    );

  return actividades.length > 0 || hayInscripciones;
}

/** Comprueba referencias y borra la sección en una sola transacción (D-36). */
export async function borrarSeccion(id: string): Promise<void> {
  if (!mongoose.isValidObjectId(id)) throw NO_ENCONTRADA;
  const seccionId = new mongoose.Types.ObjectId(id);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async (tx) => {
      const seccion = await Seccion.findById(seccionId).session(tx).lean();
      if (!seccion) throw NO_ENCONTRADA;

      if (await tieneReferencias(seccionId, tx)) throw CON_HISTORIAL;

      if (hookAntesDeBorrar) await hookAntesDeBorrar(seccionId);

      const resultado = await Seccion.deleteOne({ _id: seccionId }, { session: tx });
      if (resultado.deletedCount !== 1) {
        throw NO_ENCONTRADA;
      }
    });
  } finally {
    await session.endSession();
  }
}
