import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import type { Types } from "mongoose";
import { z } from "zod";
import { Sesion } from "../models/sesiones.js";
import { Usuario } from "../models/usuario.js";
import { AppError } from "../compartido/errores/index.js";

export const DURACION_SESION_MS = 24 * 60 * 60 * 1000;

const entradaLogin = z.object({
  email: z.email(),
  password: z.string().min(8).max(128),
});

export type ResultadoLogin = {
  usuario: { _id: Types.ObjectId; email: string; rol: string };
  tokenSesion: string;
};

type ContextoLogin = { ip: string | null; userAgent: string | null };

// Hash dummy argon2id (mismos parámetros por defecto que los reales) para igualar
// el tiempo cuando la cuenta no existe. Se genera al arrancar, no se escribe a mano.
// argon2.verify(dummy, cualquierCosa) devuelve false sin lanzar (hash válido).
let hashDummy: string | undefined;

export async function inicializarLogin(): Promise<void> {
  if (hashDummy) return;
  hashDummy = await argon2.hash("dummy-login-no-cuenta", { type: argon2.argon2id });
}

async function obtenerHashDummy(): Promise<string> {
  if (!hashDummy) {
    await inicializarLogin();
  }
  return hashDummy as string;
}

export async function login(
  datos: unknown,
  contexto: ContextoLogin = { ip: null, userAgent: null },
): Promise<ResultadoLogin> {
  try {
    // 1) Validar entrada antes de tocar la BD.
    const { email, password } = entradaLogin.parse(datos);
    const correo = email.trim().toLowerCase();

    // 2) Buscar cuenta.
    const usuario = await Usuario.findOne({ email: correo }).lean();

    // 3) Verificar contraseña SIEMPRE (también si la cuenta no existe) para no
    //    filtrar existencia por tiempo de respuesta. El hash dummy es argon2id válido.
    const hashAComparar = usuario?.passwordHash ?? (await obtenerHashDummy());
    const passwordOk = await argon2.verify(hashAComparar, password);

    if (!usuario || !passwordOk) {
      // Mismo error tanto si no existe la cuenta como si la contraseña es incorrecta.
      throw new AppError("CREDENCIALES_NO_VALIDAS", 401, "Correo o contraseña incorrectos");
    }

    // 4) Solo tras acertar la contraseña se comprueba el estado de la cuenta.
    if (!usuario.activo) {
      throw new AppError("CUENTA_DESACTIVADA", 403, "Tu cuenta está desactivada; contacta con la asociación");
    }

    const ahora = new Date();
    const tokenSesion = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(tokenSesion).digest("hex");
    const ip = contexto.ip?.slice(0, 45) ?? null;
    const userAgent = contexto.userAgent?.slice(0, 255) ?? null;

    await Sesion.create({
      usuarioId: usuario._id,
      tokenHash,
      expiraEn: new Date(ahora.getTime() + DURACION_SESION_MS),
      revocadaEn: null,
      ultimoUso: ahora,
      ip,
      userAgent,
      createdAt: ahora,
    });

    // El token solo se devuelve internamente para establecer la cookie; nunca va al JSON.
    return {
      usuario: { _id: usuario._id, email: usuario.email, rol: usuario.rol },
      tokenSesion,
    };
  } catch (err) {
    if (err instanceof z.ZodError) {
      throw new AppError("DATOS_INVALIDOS", 400, "Datos de entrada no válidos");
    }
    throw err;
  }
}
