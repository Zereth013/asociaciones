import { createHash } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import { SESION_COOKIE } from "./config/cookies.js";
import { env } from "./compartido/config/env.js";
import { requiereRol } from "./middleware/requiereRol.js";
import { requiereSesion } from "./middleware/requiereSesion.js";
import { Sesion } from "./models/sesiones.js";
import { actualizarSeccion } from "./servicios/actualizarSeccion.js";
import { borrarSeccion } from "./servicios/borrarSeccion.js";
import { DURACION_SESION_MS, login } from "./servicios/login.js";
import { reclamarInvitacion } from "./servicios/reclamarInvitacion.js";
import { manejadorErrores, rutaNoEncontrada } from "./compartido/http/index.js";
import { Usuario } from "./models/usuario.js";
import { AppError } from "./compartido/errores/index.js";
import {
  actualizarSocio,
  listarSocios,
  obtenerSocio,
  crearSocio,
  darDeBaja,
  cambiarSeccion,
  activarSocio,
  comprobarPermisoFicha,
} from "./modulos/socios/index.js";
import { listarSecciones } from "./modulos/secciones/index.js";
import { guardarSalud, obtenerSalud } from "./modulos/salud/index.js";
import { crearAccesoScouter } from "./modulos/usuarios/index.js";
import { crearInvitacion } from "./modulos/familias/index.js";

export const app = express();

app.use(express.json());
app.use(cookieParser());

function opcionesCookieSesion() {
  return {
    httpOnly: true,
    // Secure solo en producción: en http://localhost muchos navegadores no guardan
    // la cookie si lleva Secure. En producción es obligatorio (HTTPS).
    secure: env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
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
  const cuerpo = req.body as { email?: unknown } | undefined;
  const correo = typeof cuerpo?.email === "string" ? cuerpo.email.trim().toLowerCase() : "";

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

  const resultado = await reclamarInvitacion(req.body);
  res.json(resultado);
});

app.post("/api/auth/login", async (req, res) => {
  const resultado = await login(req.body, {
    ip: req.ip ?? req.socket.remoteAddress ?? null,
    userAgent: req.get("user-agent") ?? null,
  });
  res.cookie(SESION_COOKIE, resultado.tokenSesion, {
    ...opcionesCookieSesion(),
    maxAge: DURACION_SESION_MS,
  });
  res.status(200).json({ usuario: resultado.usuario });
});

app.get("/api/auth/sesion", requiereSesion, async (req, res) => {
  const id = req.autenticacion?._id;
  const usuario = await Usuario.findById(id);
  if (!usuario) {
    throw new AppError("SESION_NO_VALIDA", 401, "Sesión no válida");
  } else {
    res.status(200).json({ usuario: { _id: usuario._id, email: usuario.email, rol: usuario.rol } });
  }
});

app.post("/api/auth/logout", async (req, res) => {
  const token = (req.cookies as Record<string, unknown> | undefined)?.[SESION_COOKIE];

  try {
    if (typeof token === "string" && token.length > 0) {
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await Sesion.updateOne(
        { tokenHash, revocadaEn: null, expiraEn: { $gt: new Date() } },
        { $set: { revocadaEn: new Date() } },
      );
    }
  } catch (err) {
    // El logout nunca falla para el usuario. Pero el fallo debe quedar registrado.
    console.error("Error revocando sesión en logout:", err);
  }

  res.clearCookie(SESION_COOKIE, opcionesCookieSesion());
  res.status(200).end();
});

app.delete("/api/secciones/:id", requiereSesion, requiereRol("admin"), async (req, res) => {
  const id = req.params.id;
  await borrarSeccion(Array.isArray(id) ? (id[0] ?? "") : id);
  res.status(200).end();
});

app.patch("/api/secciones/:id", requiereSesion, requiereRol("admin"), async (req, res) => {
  const id = req.params.id;
  const seccion = await actualizarSeccion(Array.isArray(id) ? (id[0] ?? "") : id, req.body);
  res.status(200).json(seccion);
});
//ver lista de socios
app.get("/api/socios", requiereSesion, requiereRol("admin", "responsable"), async (req, res) => {
  const socios = await listarSocios(req.autenticacion?.rol === "admin");
  res.status(200).json({ socios });
});
//dar de alta a un socio
app.post("/api/socios", requiereSesion, requiereRol("admin"), async (req, res) => {
  const socio = await crearSocio(req.body);
  res.status(201).json({ socio });
});
//ver datos de un socio en concreto
app.get("/api/socios/:id", requiereSesion, requiereRol("admin", "responsable"), async (req, res) => {
  const socio = await obtenerSocio(String(req.params.id));
  await comprobarPermisoFicha(req.autenticacion, socio);
  res.status(200).json({ socio });
});
//modificar al socio
app.patch("/api/socios/:id", requiereSesion, requiereRol("admin", "responsable"), async (req, res) => {
  const socio = await actualizarSocio(String(req.params.id), req.body, req.autenticacion);
  res.status(200).json({ socio });
});
//listar secciones activas
// MEJORA 16 (limpieza): `req` no se usa: por convenio, `_req`.
app.get("/api/secciones", requiereSesion, requiereRol("admin", "responsable"), async (req, res) => {
  const secciones = await listarSecciones();
  res.status(200).json({ secciones });
});
//dar de baja a un socio
app.post("/api/socios/:id/baja", requiereSesion, requiereRol("admin"), async (req, res) => {
  const socio = await darDeBaja(String(req.params.id), req.body);
  res.status(200).json({ socio });
});
//cambiar de sección a un socio
app.post("/api/socios/:id/seccion", requiereSesion, requiereRol("admin"), async (req, res) => {
  const socio = await cambiarSeccion(String(req.params.id), req.body);
  res.status(200).json({ socio });
});
app.post("/api/socios/:id/activar", requiereSesion, requiereRol("admin"), async (req, res) => {
  const socio = await activarSocio(String(req.params.id));
  res.status(200).json({ socio });
});
//ver los datos de salud de un socio
app.get("/api/socios/:id/salud", requiereSesion, requiereRol("admin", "responsable"), async (req, res) => {
  const salud = await obtenerSalud(String(req.params.id));
  res.status(200).json({ salud });
});
//guardar los datos de salud de un socio
app.put("/api/socios/:id/salud", requiereSesion, requiereRol("admin"), async (req, res) => {
  const salud = await guardarSalud(String(req.params.id), req.body, String(req.autenticacion?._id));
  res.status(200).json({ salud });
});
//dar acceso a un scouter
app.post("/api/socios/:id/acceso", requiereSesion, requiereRol("admin"), async (req, res) => {
  const acceso = await crearAccesoScouter(String(req.params.id), req.body);
  res.status(201).json({ acceso });
});
//invitar a la familia de un educando
app.post("/api/socios/:id/invitaciones", requiereSesion, requiereRol("admin"), async (req, res) => {
  const invitacion = await crearInvitacion(String(req.params.id), req.body, req.autenticacion?._id);
  res.status(201).json({ invitacion });
});
// Siempre al final: Express recorre las rutas en el orden en que se registran.
app.use(rutaNoEncontrada);
app.use(manejadorErrores);
