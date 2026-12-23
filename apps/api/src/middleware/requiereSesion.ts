import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { SESION_COOKIE } from "../config/cookies.js";
import { Sesion } from "../models/sesiones.js";
import { Usuario } from "../models/usuario.js";

const ERROR_SESION_NO_VALIDA = {
  code: "SESION_NO_VALIDA",
  message: "Sesión no válida",
} as const;

function responderSesionNoValida(res: Response): void {
  res.status(401).json(ERROR_SESION_NO_VALIDA);
}

export async function requiereSesion(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = (req.cookies as Record<string, unknown> | undefined)?.[SESION_COOKIE];
  if (typeof token !== "string" || token.length === 0) {
    responderSesionNoValida(res);
    return;
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const ahora = new Date();
  const sesion = await Sesion.findOne({
    tokenHash,
    revocadaEn: null,
    expiraEn: { $gt: ahora },
  }).lean();
  if (!sesion) {
    responderSesionNoValida(res);
    return;
  }

  const usuario = await Usuario.findById(sesion.usuarioId)
    .select({ _id: 1, rol: 1, activo: 1 })
    .lean();
  if (!usuario || usuario.activo !== true) {
    responderSesionNoValida(res);
    return;
  }

  req.autenticacion = {
    _id: usuario._id,
    rol: usuario.rol,
    sesionId: sesion._id,
  };
  next();
}
