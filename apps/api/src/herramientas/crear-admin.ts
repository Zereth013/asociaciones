import mongoose from "mongoose";
import { env } from "../compartido/config/env.js";
import { crearAdministrador } from "../modulos/usuarios/index.js";
import { OPCIONES_CONEXION } from "../compartido/db/indices.js";

try {
  const correo = process.argv[2];
  if (!correo) {
    throw Error("Uso: npm run crear-admin -- correo@ejemplo.com");
  } else {
    await mongoose.connect(env.MONGODB_URI, { ...OPCIONES_CONEXION, serverSelectionTimeoutMS: 5_000 });
    const resultado = await crearAdministrador(correo);
    console.log(`Correo: ${resultado.email}`);
    console.log(`Contraseña: ${resultado.password}`);
  }
} catch (error) {
  process.exitCode = 1;
  console.error(error instanceof Error ? error.message : String(error));
} finally {
  await mongoose.disconnect();
}
