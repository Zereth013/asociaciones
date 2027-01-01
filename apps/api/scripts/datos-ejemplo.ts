import mongoose from "mongoose";
import { env } from "../src/compartido/config/env.js";
import { OPCIONES_CONEXION } from "../src/compartido/db/indices.js";
import { AsignacionSeccion } from "../src/models/asignacionSeccion.js";
import { Seccion } from "../src/models/seccion.js";
import { type EstadoSocio, type FuncionSocio, Socio } from "../src/models/socio.js";

/**
 * Llena la base de desarrollo con secciones y asociados inventados.
 * No borra nada: si ya hay secciones o asociados, se niega.
 */
const SECCIONES = ["Castores", "Manada", "Tropa", "Escultas", "Clan"];

const SOCIOS: [nombre: string, apellidos: string, funcion: FuncionSocio, estado: EstadoSocio, seccion: number][] = [
  ["Lía", "Ejemplo Arce", "educando", "activo", 0],
  ["Bruno", "Ejemplo Arce", "educando", "activo", 1],
  ["Noa", "Ficticia Robles", "educando", "prueba", 0],
  ["Teo", "Inventado Sanz", "educando", "activo", 1],
  ["Vera", "Muestra Gil", "educando", "activo", 2],
  ["Izan", "Prueba Cano", "educando", "baja", 2],
  ["Marta", "Simulada Vega", "scouter", "activo", 0],
  ["Hugo", "Supuesto Rey", "scouter", "activo", 1],
  ["Nora", "Ejemplo Luna", "educando", "activo", 3],
  ["Leo", "Ficticio Mora", "educando", "prueba", 4],
];

try {
  if (env.NODE_ENV !== "development") throw new Error("Solo se puede usar en desarrollo.");
  await mongoose.connect(env.MONGODB_URI, { ...OPCIONES_CONEXION, serverSelectionTimeoutMS: 5_000 });
  if ((await Seccion.exists({})) || (await Socio.exists({}))) {
    throw new Error("La base ya tiene secciones o asociados; no se ha cambiado nada.");
  }

  await mongoose.connection.transaction(async (session) => {
    const secciones = await Seccion.create(
      SECCIONES.map((nombre, i) => ({ nombre, orden: i + 1 })),
      { session, ordered: true },
    );
    const fechaAlta = new Date("2026-09-15");
    const socios = await Socio.create(
      SOCIOS.map(([nombre, apellidos, funcion, estado]) => ({ nombre, apellidos, funcion, estado, fechaAlta })),
      { session, ordered: true },
    );
    await AsignacionSeccion.create(
      socios.map((socio, i) => ({
        socioId: socio._id,
        seccionId: secciones[SOCIOS[i][4]]._id,
        fechaInicio: fechaAlta,
        fechaFin: socio.estado === "baja" ? new Date("2026-12-01") : null,
      })),
      { session, ordered: true },
    );
  });
  console.log(`Creadas ${SECCIONES.length} secciones y ${SOCIOS.length} asociados inventados.`);
} catch (error) {
  process.exitCode = 1;
  console.error(error instanceof Error ? error.message : String(error));
} finally {
  await mongoose.disconnect();
}
