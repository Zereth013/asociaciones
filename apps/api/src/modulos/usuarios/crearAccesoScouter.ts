import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../compartido/errores/index.js";
import { Socio } from "../../models/socio.js";
import { Usuario } from "../../models/usuario.js";
import { obtenerSocio } from "../socios/index.js";

const esquema = z.strictObject({ email: z.string().trim().toLowerCase().pipe(z.email()) });

export async function crearAccesoScouter(socioId: string, cuerpo: unknown) {
  const datos = esquema.safeParse(cuerpo);
  if (!datos.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "El correo no es válido");
  }
  const { email } = datos.data;
  await obtenerSocio(socioId);
  if (await Usuario.exists({ email })) {
    throw new AppError("CORREO_DUPLICADO", 409, "Ya existe una cuenta con ese correo");
  }

  const password = randomBytes(18).toString("base64url");
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  await mongoose.connection.transaction(async (session) => {
    const [usuario] = await Usuario.create([{ email, passwordHash, rol: "responsable" }], { session });
    const socio = await Socio.findOneAndUpdate(
      { _id: socioId, funcion: "scouter", estado: { $ne: "baja" }, usuarioId: null },
      { $set: { usuarioId: usuario._id } },
      { session },
    );
    if (!socio) {
      throw new AppError("SOCIO_NO_DISPONIBLE", 409, "Solo se da acceso a scouters de alta y sin cuenta");
    }
  });

  return { email, password };
}
