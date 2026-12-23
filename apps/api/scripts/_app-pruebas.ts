import cookieParser from "cookie-parser";
import express, { type Express } from "express";
import { app } from "../src/app.js";

/**
 * Aplicación para las pruebas que necesitan rutas propias. Se montan delante de la
 * API real porque esta termina en un 404 que no deja pasar nada añadido después.
 */
export function crearAppPruebas(montarRutas: (pruebas: Express) => void): Express {
  const pruebas = express();
  pruebas.use(cookieParser());
  montarRutas(pruebas);
  pruebas.use(app);
  return pruebas;
}
