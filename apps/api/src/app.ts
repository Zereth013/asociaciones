import express from "express";
import { AppError, reclamarInvitacion } from "./servicios/reclamarInvitacion.js";

export const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Defensa complementaria al contador de la invitación. En memoria y por
// proceso: en producción sustituir por Redis y configurar `trust proxy`
// si la API está detrás de un reverse proxy.
const VENTANA_MS = 15 * 60 * 1000;
const MAX_POR_IP = 20;
const MAX_POR_EMAIL = 10;

type Ventana = { hasta: number; cuenta: number };
const ventanas = new Map<string, Ventana>();

function pasarLimite(clave: string, max: number, ahora: number): boolean {
  const actual = ventanas.get(clave);
  if (!actual || ahora >= actual.hasta) {
    ventanas.set(clave, { hasta: ahora + VENTANA_MS, cuenta: 1 });
    return true;
  }
  if (actual.cuenta >= max) return false;
  actual.cuenta += 1;
  return true;
}

function limpiarVentanas(ahora: number): void {
  if (ventanas.size < 1_000) return;
  for (const [clave, valor] of ventanas) {
    if (ahora >= valor.hasta) ventanas.delete(clave);
  }
}

app.post("/api/invitaciones/reclamar", async (req, res) => {
  const ahora = Date.now();
  const ip = req.ip ?? req.socket.remoteAddress ?? "ip-desconocida";
  const correo = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";

  limpiarVentanas(ahora);
  const porIp = pasarLimite(`ip:${ip}`, MAX_POR_IP, ahora);
  const porEmail = correo ? pasarLimite(`email:${correo}`, MAX_POR_EMAIL, ahora) : true;
  if (!porIp || !porEmail) {
    res.status(429).json({
      code: "DEMASIADAS_SOLICITUDES",
      message: "Demasiados intentos. Inténtalo más tarde.",
    });
    return;
  }

  try {
    const resultado = await reclamarInvitacion(req.body);
    res.json(resultado);
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.httpStatus).json({ code: err.code, message: err.message });
      return;
    }
    console.error("Error al reclamar invitación:", err);
    res.status(500).json({ code: "ERROR_INTERNO", message: "Error interno" });
  }
});
