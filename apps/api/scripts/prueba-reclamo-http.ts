import { app } from "../src/app.js";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { Invitacion } from "../src/models/invitacion.js";
import { Socio } from "../src/models/socio.js";
import { Usuario } from "../src/models/usuario.js";

let servidor: ReturnType<typeof app.listen> | undefined;

try {
  await conectarBdPruebas();
  await reiniciarBdPruebas();

  // La constante no puede volver a ser undefined, así que TypeScript la admite dentro de la función.
  const escuchando = app.listen(0, "127.0.0.1");
  servidor = escuchando;

  await new Promise<void>((resolve) => {
    escuchando.once("listening", resolve);
  });

  const direccion = escuchando.address();
  if (!direccion || typeof direccion === "string") {
    throw new Error("No se pudo obtener el puerto del servidor");
  }

  const url = `http://127.0.0.1:${direccion.port}`;
  const respuesta = await fetch(`${url}/api/invitaciones/reclamar`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(respuesta.status, 400);
  assert.deepStrictEqual(await respuesta.json(), {
    code: "DATOS_INVALIDOS",
    message: "Datos de entrada no válidos",
  });
  // Preparar: un admin, un socio y una invitación para un correo concreto.
  const admin = await Usuario.create({
    email: "admin@ejemplo.com",
    passwordHash: "hash-que-esta-prueba-no-usa",
    rol: "admin",
    activo: true,
  });
  const socio = await Socio.create({ nombre: "Socio invitado", estado: "activo" });
  const token = randomBytes(32).toString("base64url");
  await Invitacion.create({
    socioId: socio._id,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    emailDestino: "familia@ejemplo.com",
    estado: "pendiente",
    creadoPor: admin._id,
    expiraEn: new Date(Date.now() + 60 * 60 * 1000),
  });

  const reclamar = (email: string) =>
    fetch(`${url}/api/invitaciones/reclamar`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, email, password: "clave-de-prueba", datosTutor: { nombre: "Tutor" } }),
    });

  // 1) Otro correo: se rechaza y la invitación sigue pendiente.
  const ajena = await reclamar("otra@ejemplo.com");
  assert.equal(ajena.status, 409);
  assert.deepStrictEqual(await ajena.json(), {
    code: "INVITACION_NO_VALIDA",
    message: "Invitación no válida, ya usada o expirada",
  });

  // 2) El correo de destino: se acepta.
  const correcta = await reclamar("familia@ejemplo.com");
  assert.equal(correcta.status, 200);
  const cuerpo = (await correcta.json()) as { usuario: { email: string } };
  assert.equal(cuerpo.usuario.email, "familia@ejemplo.com");

  // 3) Límite: 10 peticiones por correo; la undécima se rechaza.
  for (let intento = 1; intento <= 10; intento++) {
    assert.equal((await reclamar("insistente@ejemplo.com")).status, 409);
  }
  assert.equal((await reclamar("insistente@ejemplo.com")).status, 429);
} finally {
  // Cerrar servidor HTTP
  const abierto = servidor;
  if (abierto) {
    await new Promise<void>((resolve, reject) => {
      abierto.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  // Desconectar MongoDB
  await desconectarBd();
}
