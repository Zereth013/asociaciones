import { createHash, randomBytes } from "node:crypto";
import type { Types } from "mongoose";
import { z } from "zod";
import { AppError } from "../../compartido/errores/index.js";
import { Invitacion } from "../../models/invitacion.js";
import { obtenerSocio } from "../socios/index.js";

const SIETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;
const esquema = z.strictObject({ email: z.string().trim().toLowerCase().pipe(z.email()) });

export async function crearInvitacion(socioId: string, cuerpo: unknown, creadoPor: Types.ObjectId | undefined) {
  const datos = esquema.safeParse(cuerpo);
  if (!datos.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "El correo no es válido");
  }
  const socio = await obtenerSocio(socioId);
  if (socio.funcion !== "educando" || socio.estado === "baja") {
    throw new AppError("SOCIO_NO_DISPONIBLE", 409, "Solo se invita a familias de educandos de alta");
  }

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiraEn = new Date(Date.now() + SIETE_DIAS_MS);
  await Invitacion.create({ socioId, tokenHash, emailDestino: datos.data.email, creadoPor, expiraEn });

  return { email: datos.data.email, token, expiraEn };
}
