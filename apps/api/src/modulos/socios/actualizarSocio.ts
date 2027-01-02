import { z } from "zod";
// MEJORA 16 (limpieza): importar de "errores/index.js", como en obtenerSocio.ts.
import { AppError } from "../../compartido/errores/AppError.js";
import { Socio } from "../../models/socio.js";
import { obtenerSocio } from "./obtenerSocio.js";
import type { AutenticacionSesion } from "../../types/autenticacion.js";

const esquema = z
  .strictObject({
    nombre: z.string().trim().min(1).max(80),
    apellidos: z.string().trim().min(1).max(120),
    funcion: z.enum(["educando", "scouter"]),
    fechaNacimiento: z.iso.date().or(z.literal("")),
    numeroAsde: z.string().trim().max(20),
    dni: z.string().trim().max(20),
    email: z.email().max(254).or(z.literal("")),
    telefonos: z.array(z.string().trim().min(1).max(20)).max(5),
    direccion: z.string().trim().max(200),
    codigoPostal: z.string().trim().max(10),
    municipio: z.string().trim().max(80),
    tallaCamiseta: z.string().trim().max(10),
    bonoTransporte: z.boolean().nullable(),
    observaciones: z.string().trim().max(1000),
  })
  .partial()
  .refine((datos) => Object.keys(datos).length > 0, {
    message: "Debes indicar al menos un campo a actualizar",
  });

export async function actualizarSocio(id: string, cuerpo: unknown, usuario: AutenticacionSesion | undefined) {
  const datos = esquema.safeParse(cuerpo);
  if (!datos.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "Revisa los datos del asociado");
  }

  const socio = await obtenerSocio(id);
  if (usuario?.rol !== "admin") {
    const esSuya = socio.usuarioId?.equals(usuario?._id) ?? false;
    const cambiaFuncion = datos.data.funcion !== undefined && datos.data.funcion !== socio.funcion;
    if (!esSuya || cambiaFuncion) {
      throw new AppError("SIN_PERMISO", 403, "Solo puedes modificar tus propios datos");
    }
  }
  await Socio.updateOne({ _id: id }, { $set: datos.data });
  return obtenerSocio(id);
}
