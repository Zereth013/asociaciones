import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errores/index.js";

/** Se monta después de todas las rutas: solo llega aquí lo que ninguna ha atendido. */
export function rutaNoEncontrada(_req: Request, res: Response): void {
  res.status(404).json({ code: "RUTA_NO_ENCONTRADA", message: "La ruta no existe" });
}

/**
 * Express y su lector de JSON marcan con un `status` 4xx los errores que causa el
 * cliente: cuerpo mal formado, demasiado grande o una URL imposible de decodificar.
 */
function estadoDeCliente(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null || !("status" in err)) return undefined;
  const { status } = err;
  return typeof status === "number" && status >= 400 && status < 500 ? status : undefined;
}

/** Último eslabón: ningún error sale de la API como HTML ni con detalles internos. */
export function manejadorErrores(err: unknown, req: Request, res: Response, next: NextFunction): void {
  // Si la respuesta ya ha empezado, solo Express puede cortarla.
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.httpStatus).json({ code: err.code, message: err.message });
    return;
  }

  const estado = estadoDeCliente(err);
  if (estado !== undefined) {
    // No se registra: el error lleva el cuerpo recibido, que puede incluir una contraseña.
    res.status(estado).json({ code: "DATOS_INVALIDOS", message: "Datos de entrada no válidos" });
    return;
  }

  console.error(`Error no controlado en ${req.method} ${req.path}:`, err);
  res.status(500).json({ code: "ERROR_INTERNO", message: "Error interno" });
}
