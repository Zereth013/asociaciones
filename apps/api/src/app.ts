import { createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import { env } from "./config/env.js";
import { login } from "./servicios/login.js";
import { AppError, reclamarInvitacion } from "./servicios/reclamarInvitacion.js";

export const app = express();

app.use(express.json());

const SESION_COOKIE = "sid";
const SESION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type SesionPayload = { sub: string; email: string; rol: string; exp: number };

function base64url(valor: string): string {
  return Buffer.from(valor, "utf8").toString("base64url");
}

function firmarSesion(payload: SesionPayload): string {
  const cuerpo = base64url(JSON.stringify(payload));
  const firma = createHmac("sha256", env.SESSION_SECRET).update(cuerpo).digest("base64url");
  return `${cuerpo}.${firma}`;
}

function verificarSesion(token: string): SesionPayload | null {
  const [cuerpo, firma] = token.split(".");
  if (!cuerpo || !firma) return null;
  const esperada = createHmac("sha256", env.SESSION_SECRET).update(cuerpo).digest("base64url");
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")) as SesionPayload;
    if (typeof payload.exp !== "number" || Date.now() >= payload.exp) return null;
    if (typeof payload.sub !== "string" || typeof payload.email !== "string" || typeof payload.rol !== "string") return null;
    return payload;
  } catch {
    return null;
  }
}

function opcionesCookieSesion() {
  return {
    httpOnly: true,
    // Secure solo en producción: en http://localhost muchos navegadores no guardan
    // la cookie si lleva Secure. En producción es obligatorio (HTTPS).
    secure: env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESION_MAX_AGE_MS,
  };
}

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

app.post("/api/auth/login", async (req, res) => {
  try {
    const resultado = await login(req.body);
    const payload: SesionPayload = {
      sub: String(resultado.usuario._id),
      email: resultado.usuario.email,
      rol: resultado.usuario.rol,
      exp: Date.now() + SESION_MAX_AGE_MS,
    };
    res.cookie(SESION_COOKIE, firmarSesion(payload), opcionesCookieSesion());
    res.status(200).json(resultado);
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.httpStatus).json({ code: err.code, message: err.message });
      return;
    }
    console.error("Error en login:", err);
    res.status(500).json({ code: "ERROR_INTERNO", message: "Error interno" });
  }
});

app.post("/api/auth/logout", (_req, res) => {
  // Borra la cookie. Sesión stateless: un token ya copiado sigue válido hasta expirar.
  res.clearCookie(SESION_COOKIE, { ...opcionesCookieSesion(), maxAge: undefined });
  res.status(204).end();
});

// Exportado para tests que necesiten verificar forma de la cookie sin exponer secretos.
export const __test = { verificarSesion, SESION_COOKIE };
