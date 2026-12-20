import type { NextFunction, Request, Response } from "express";
import type { Rol } from "../models/usuario.js";

const SESION_NO_VALIDA = {
  code: "SESION_NO_VALIDA",
  message: "Sesión no válida",
} as const;

const ROL_NO_AUTORIZADO = {
  code: "ROL_NO_AUTORIZADO",
  message: "No tienes permiso para esta acción",
} as const;

/**
 * Se monta después de `requiereSesion`: lee el rol de `req.autenticacion`,
 * que se obtiene de la BD en esa misma petición.
 */
export function requiereRol(...roles: Rol[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.autenticacion) {
      res.status(401).json(SESION_NO_VALIDA);
      return;
    }
    // Fallar cerrado: una lista vacía no autoriza a nadie.
    if (roles.length === 0 || !roles.includes(req.autenticacion.rol)) {
      res.status(403).json(ROL_NO_AUTORIZADO);
      return;
    }
    next();
  };
}
