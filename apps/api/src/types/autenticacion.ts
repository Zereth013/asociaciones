import type { Request } from "express";
import type { Types } from "mongoose";
import type { Rol } from "../models/usuario.js";

export interface AutenticacionSesion {
  _id: Types.ObjectId;
  rol: Rol;
  sesionId: Types.ObjectId;
}

declare global {
  // Así se amplían los tipos de Express; no hay alternativa con módulos ES.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      autenticacion?: AutenticacionSesion;
    }
  }
}

export type RequestAutenticado = Request & { autenticacion: AutenticacionSesion };

export function esRequestAutenticado(req: Request): req is RequestAutenticado {
  return req.autenticacion !== undefined;
}
