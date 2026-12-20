import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import mongoose, { type Types } from "mongoose";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Seccion } from "../src/models/seccion.js";
import { Sesion } from "../src/models/sesiones.js";
import { Usuario, type Rol } from "../src/models/usuario.js";
import {
  establecerHookAntesDeActualizar,
  establecerHookAntesDeBorrar,
} from "../src/servicios/borrarSeccion.hooks-test.js";
import { conectarBdPruebas, desconectarBd, limpiarColecciones } from "./_db-pruebas.js";

const { dbName } = await conectarBdPruebas();

let server: Server | undefined;
let baseUrl = "";
let ordenSiguiente = 1;

async function arrancarApp(): Promise<void> {
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server!.address();
  if (!addr || typeof addr === "string") {
    throw new Error("No se pudo obtener el puerto del servidor de prueba");
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
}

async function pararApp(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server!.close((err) => (err ? reject(err) : resolve())));
}

async function limpiarEstado(): Promise<void> {
  await limpiarColecciones("usuarios", "sesiones", "secciones");
  ordenSiguiente = 1;
}

async function crearIdentidad(rol: Rol): Promise<{ usuarioId: Types.ObjectId; token: string }> {
  const usuario = await Usuario.create({
    email: `patch-${randomBytes(8).toString("hex")}@ejemplo.com`,
    passwordHash: "hash-no-usado-por-este-test",
    rol,
    activo: true,
  });
  const token = randomBytes(32).toString("base64url");
  await Sesion.create({
    usuarioId: usuario._id,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiraEn: new Date(Date.now() + 60_000),
    revocadaEn: null,
    ultimoUso: new Date(),
    ip: null,
    userAgent: null,
    createdAt: new Date(),
  });
  return { usuarioId: usuario._id, token };
}

async function crearSeccion(responsableIds: Types.ObjectId[] = []): Promise<Types.ObjectId> {
  const seccion = await Seccion.create({
    nombre: `Sección ${randomBytes(4).toString("hex")}`,
    descripcion: "Descripción inicial",
    responsableIds,
    activa: true,
    orden: ordenSiguiente++,
  });
  return seccion._id;
}

function pedirPatch(id: string, body: unknown, token?: string): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token !== undefined) headers.cookie = `${SESION_COOKIE}=${token}`;
  return fetch(`${baseUrl}/api/secciones/${id}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
}

function pedirDelete(id: string, token?: string): Promise<Response> {
  const headers: Record<string, string> = {};
  if (token !== undefined) headers.cookie = `${SESION_COOKIE}=${token}`;
  return fetch(`${baseUrl}/api/secciones/${id}`, { method: "DELETE", headers });
}

async function assertErrorJson(
  respuesta: Response,
  status: number,
  code: string,
  caso: string,
): Promise<void> {
  assert.equal(respuesta.status, status, `${caso}: HTTP ${status} (recibido ${respuesta.status})`);
  const cuerpo = (await respuesta.json()) as Record<string, unknown>;
  assert.equal(cuerpo.code, code, `${caso}: código ${code}`);
}

// 1) Admin cambia nombre -> 200, y Seccion.findById devuelve el nuevo nombre.
async function probarCambioNombre(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const seccionId = await crearSeccion();

  const respuesta = await pedirPatch(
    seccionId.toString(),
    { nombre: "  Manada Waingunga  " },
    admin.token,
  );
  assert.equal(respuesta.status, 200, `1) cambiar nombre: HTTP 200 (recibido ${respuesta.status})`);
  const cuerpo = (await respuesta.json()) as { nombre: string };
  assert.equal(cuerpo.nombre, "Manada Waingunga", "1) respuesta contiene nombre normalizado");

  const enBd = await Seccion.findById(seccionId).lean();
  assert.equal(enBd?.nombre, "Manada Waingunga", "1) Seccion.findById devuelve el nuevo nombre");
  console.log("OK 1 - admin cambia nombre -> 200 y actualizado en BD");
}

// 2) Admin cambia activa: false -> 200, y la sección sigue con sus responsableIds intactos.
async function probarDesactivarConservaResponsables(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const resp1 = new mongoose.Types.ObjectId();
  const resp2 = new mongoose.Types.ObjectId();
  const seccionId = await crearSeccion([resp1, resp2]);

  const respuesta = await pedirPatch(
    seccionId.toString(),
    { activa: false },
    admin.token,
  );
  assert.equal(respuesta.status, 200, `2) activa false: HTTP 200 (recibido ${respuesta.status})`);

  const enBd = await Seccion.findById(seccionId).lean();
  assert.equal(enBd?.activa, false, "2) activa pasa a false");
  assert.deepStrictEqual(
    enBd?.responsableIds.map((id) => id.toString()),
    [resp1.toString(), resp2.toString()],
    "2) responsableIds intactos",
  );
  console.log("OK 2 - admin cambia activa: false -> 200 y responsableIds intactos");
}

// 3) Admin envía orden: 9 -> 400 DATOS_INVALIDOS, y orden en BD no cambia.
async function probarRechazaOrden(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const seccionId = await crearSeccion();
  const antes = await Seccion.findById(seccionId).lean();

  await assertErrorJson(
    await pedirPatch(seccionId.toString(), { orden: 9 }, admin.token),
    400,
    "DATOS_INVALIDOS",
    "3) orden no permitido",
  );

  const despues = await Seccion.findById(seccionId).lean();
  assert.equal(despues?.orden, antes?.orden, "3) orden en BD no cambia");
  console.log("OK 3 - orden: 9 -> 400 DATOS_INVALIDOS y orden intacto");
}

// 4) Admin envía responsableIds: [] -> 400, y los responsables siguen.
async function probarRechazaResponsables(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const resp = new mongoose.Types.ObjectId();
  const seccionId = await crearSeccion([resp]);

  await assertErrorJson(
    await pedirPatch(seccionId.toString(), { responsableIds: [] }, admin.token),
    400,
    "DATOS_INVALIDOS",
    "4) responsableIds no permitido",
  );

  const enBd = await Seccion.findById(seccionId).lean();
  assert.deepStrictEqual(
    enBd?.responsableIds.map((id) => id.toString()),
    [resp.toString()],
    "4) los responsables siguen en BD",
  );
  console.log("OK 4 - responsableIds: [] -> 400 DATOS_INVALIDOS y responsables intactos");
}

// 5) Cuerpo vacío {} -> 400.
async function probarCuerpoVacio(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const seccionId = await crearSeccion();

  await assertErrorJson(
    await pedirPatch(seccionId.toString(), {}, admin.token),
    400,
    "DATOS_INVALIDOS",
    "5) cuerpo vacío",
  );
  console.log("OK 5 - cuerpo vacío {} -> 400 DATOS_INVALIDOS");
}

// 6) nombre: "" -> 400.
async function probarNombreVacio(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const seccionId = await crearSeccion();

  await assertErrorJson(
    await pedirPatch(seccionId.toString(), { nombre: "" }, admin.token),
    400,
    "DATOS_INVALIDOS",
    "6) nombre vacío",
  );
  console.log('OK 6 - nombre: "" -> 400 DATOS_INVALIDOS');
}

// 7) Id inexistente y abc -> 404 SECCION_NO_ENCONTRADA.
async function probarInexistenteEIdInvalido(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const idInexistente = new mongoose.Types.ObjectId().toString();

  await assertErrorJson(
    await pedirPatch(idInexistente, { nombre: "Nuevo" }, admin.token),
    404,
    "SECCION_NO_ENCONTRADA",
    "7a) id inexistente",
  );
  await assertErrorJson(
    await pedirPatch("abc", { nombre: "Nuevo" }, admin.token),
    404,
    "SECCION_NO_ENCONTRADA",
    "7b) id inválido abc",
  );
  console.log("OK 7 - id inexistente y abc -> 404 SECCION_NO_ENCONTRADA");
}

// 8) Familia y responsable -> 403, y la sección no cambia (compara antes/después).
async function probarRolesSinPermiso(): Promise<void> {
  await limpiarEstado();
  const seccionId = await crearSeccion();
  const antes = await Seccion.findById(seccionId).lean();
  assert.ok(antes);

  const familia = await crearIdentidad("familia");
  const responsable = await crearIdentidad("responsable");

  await assertErrorJson(
    await pedirPatch(seccionId.toString(), { nombre: "Intento" }, familia.token),
    403,
    "ROL_NO_AUTORIZADO",
    "8a) familia",
  );
  assert.deepStrictEqual(await Seccion.findById(seccionId).lean(), antes, "8a) sección intacta");

  await assertErrorJson(
    await pedirPatch(seccionId.toString(), { nombre: "Intento" }, responsable.token),
    403,
    "ROL_NO_AUTORIZADO",
    "8b) responsable",
  );
  assert.deepStrictEqual(await Seccion.findById(seccionId).lean(), antes, "8b) sección intacta");
  console.log("OK 8 - familia y responsable -> 403 ROL_NO_AUTORIZADO y sección intacta");
}

// 9) Concurrencia DELETE vs PATCH con puntos de sincronización (ambos órdenes).
async function probarConcurrenciaDeleteYPatch(): Promise<void> {
  // 9a) PATCH primero mientras DELETE espera justo antes de deleteOne.
  await limpiarEstado();
  const adminA = await crearIdentidad("admin");
  const seccionA = await crearSeccion();

  let llegoADelete!: () => void;
  const deleteEnHueco = new Promise<void>((r) => {
    llegoADelete = r;
  });
  let liberarDelete!: () => void;
  const continuarDelete = new Promise<void>((r) => {
    liberarDelete = r;
  });

  establecerHookAntesDeBorrar(async () => {
    llegoADelete();
    await continuarDelete;
  });

  let resPatchA: Response;
  let resDeleteA: Response;
  try {
    const pDelete = pedirDelete(seccionA.toString(), adminA.token);
    await deleteEnHueco;
    resPatchA = await pedirPatch(seccionA.toString(), { nombre: "Renombrada" }, adminA.token);
    liberarDelete();
    resDeleteA = await pDelete;
  } finally {
    establecerHookAntesDeBorrar(undefined);
  }

  assert.equal(resPatchA.status, 200, "9a) PATCH primero responde 200");
  assert.ok(
    resDeleteA.status === 200 || resDeleteA.status === 409,
    `9a) DELETE responde 200 o 409 (recibido ${resDeleteA.status})`,
  );
  const enBdA = await Seccion.findById(seccionA).lean();
  if (resDeleteA.status === 200) {
    assert.equal(enBdA, null, "9a) si DELETE devolvió 200, la sección no existe después");
  } else {
    assert.equal(enBdA?.nombre, "Renombrada", "9a) si DELETE devolvió 409, conserva nuevo nombre");
  }

  // 9b) DELETE primero mientras PATCH espera justo antes de findOneAndUpdate.
  await limpiarEstado();
  const adminB = await crearIdentidad("admin");
  const seccionB = await crearSeccion();

  let llegoAPatch!: () => void;
  const patchEnHueco = new Promise<void>((r) => {
    llegoAPatch = r;
  });
  let liberarPatch!: () => void;
  const continuarPatch = new Promise<void>((r) => {
    liberarPatch = r;
  });

  establecerHookAntesDeActualizar(async () => {
    llegoAPatch();
    await continuarPatch;
  });

  let resPatchB: Response;
  let resDeleteB: Response;
  try {
    const pPatch = pedirPatch(seccionB.toString(), { nombre: "Fantasma" }, adminB.token);
    await patchEnHueco;
    resDeleteB = await pedirDelete(seccionB.toString(), adminB.token);
    liberarPatch();
    resPatchB = await pPatch;
  } finally {
    establecerHookAntesDeActualizar(undefined);
  }

  assert.equal(resDeleteB.status, 200, "9b) DELETE primero responde 200");
  await assertErrorJson(resPatchB, 404, "SECCION_NO_ENCONTRADA", "9b) PATCH tras DELETE");
  assert.equal(await Seccion.findById(seccionB).lean(), null, "9b) sección inexistente después");

  console.log("OK 9 - concurrencia DELETE vs PATCH (ambos órdenes): estado consistente");
}

try {
  console.log(`BD de pruebas: ${dbName}`);
  await Usuario.init();
  await Sesion.init();
  await Seccion.init();
  await arrancarApp();

  await probarCambioNombre();
  await probarDesactivarConservaResponsables();
  await probarRechazaOrden();
  await probarRechazaResponsables();
  await probarCuerpoVacio();
  await probarNombreVacio();
  await probarInexistenteEIdInvalido();
  await probarRolesSinPermiso();
  await probarConcurrenciaDeleteYPatch();
} catch (err) {
  const mensaje = err instanceof Error ? (err.stack ?? err.message) : String(err);
  console.error(`FALLO - prueba-actualizar-seccion\n${mensaje}`);
  process.exitCode = 1;
} finally {
  try {
    await limpiarEstado();
  } catch (err) {
    console.error("Error limpiando BD de pruebas:", err);
    process.exitCode = 1;
  }
  try {
    await pararApp();
  } catch (err) {
    console.error("Error cerrando servidor de prueba:", err);
    process.exitCode = 1;
  }
  try {
    await desconectarBd();
  } catch (err) {
    console.error("Error desconectando BD:", err);
    process.exitCode = 1;
  }
}
