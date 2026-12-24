import mongoose from "mongoose";
import { env } from "../config/env.js";
import { OPCIONES_CONEXION } from "./indices.js";

const RETRY_DELAY_MS = 5_000;

export async function connectDb(): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(env.MONGODB_URI, {
        ...OPCIONES_CONEXION,
        serverSelectionTimeoutMS: 5_000,
      });
      console.log("MongoDB conectado");
      return;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error(
        `No se pudo conectar a MongoDB (intento ${attempt}): ${detail}. Reintentando en ${RETRY_DELAY_MS / 1000}s...`,
      );
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}
