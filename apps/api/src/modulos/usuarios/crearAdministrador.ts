import { AppError } from "../../compartido/errores/index.js";
import { Usuario } from "../../models/usuario.js";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import argon2 from "argon2";

export async function crearAdministrador(correo: string): Promise<{ email: string; password: string }> {
  const email = correo.trim().toLowerCase();
  const resultado = z.email().safeParse(email);
  if (!resultado.success) {
    throw new AppError("DATOS_INVALIDOS", 400, "El correo no es válido");
  }

  const admin = await Usuario.exists({ email: email });

  if (admin) {
    throw new AppError("CORREO_DUPLICADO", 409, "Ya existe una cuenta con ese correo");
  }

  const password = randomBytes(18).toString("base64url");

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  await Usuario.create({ email: email, passwordHash: passwordHash, rol: "admin", activo: true });

  return { email, password };
}
