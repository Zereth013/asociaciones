import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import mongoose, { type Types } from "mongoose";
import { app } from "../src/app.js";
import { SESION_COOKIE } from "../src/config/cookies.js";
import { Actividad } from "../src/models/actividad.js";
import { AsignacionSeccion } from "../src/models/asignacionSeccion.js";
import { Seccion } from "../src/models/seccion.js";
import { Sesion } from "../src/models/sesiones.js";
import { Usuario, type Rol } from "../src/models/usuario.js";
import { establecerHookAntesDeBorrar } from "../src/servicios/borrarSeccion.hooks-test.js";
import { conectarBdPruebas, desconectarBd, limpiarColecciones } from "./_db-pruebas.js";

const { db, dbName } = await conectarBdPruebas();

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
  await limpiarColecciones(
    "usuarios",
    "sesiones",
    "secciones",
    "asignaciones_seccion",
    "auditoria_seccion",
    "actividades",
  );
  ordenSiguiente = 1;
}

async function crearIdentidad(rol: Rol): Promise<{ usuarioId: Types.ObjectId; token: string }> {
  const usuario = await Usuario.create({
    email: `borrar-${randomBytes(8).toString("hex")}@ejemplo.com`,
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

async function crearSeccion(): Promise<Types.ObjectId> {
  const seccion = await Seccion.create({
    nombre: `Sección ${randomBytes(4).toString("hex")}`,
    descripcion: "Descripción de prueba",
    responsableIds: [],
    activa: true,
    orden: ordenSiguiente++,
  });
  return seccion._id;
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
  const texto = await respuesta.text();
  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = JSON.parse(texto) as Record<string, unknown>;
  } catch {
    assert.fail(`${caso}: se esperaba JSON con code ${code}, recibido: ${texto}`);
  }
  assert.equal(cuerpo.code, code, `${caso}: código ${code}`);
}

// 1) Sección con asignación abierta -> 409, y la sección existe después.
async function probarSeccionConAsignacionAbierta(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const seccionId = await crearSeccion();

  await AsignacionSeccion.create({
    socioId: new mongoose.Types.ObjectId(),
    seccionId,
    fechaInicio: new Date(),
    fechaFin: null,
  });

  const respuesta = await pedirDelete(seccionId.toString(), admin.token);
  await assertErrorJson(respuesta, 409, "SECCION_CON_HISTORIAL", "1) asignación abierta");

  const seccion = await Seccion.findById(seccionId).lean();
  assert.ok(seccion, "1) asignación abierta: la sección sigue existiendo");
  console.log("OK 1 - sección con asignación abierta -> 409 SECCION_CON_HISTORIAL");
}

// 2) Sección con evento de auditoría (sin asignaciones) -> 409, y la sección existe después.
async function probarSeccionConAuditoriaSinAsignaciones(): Promise<void> {
  // 2a) Evento con seccionDestinoId (traslado de entrada o alta).
  await limpiarEstado();
  const adminDestino = await crearIdentidad("admin");
  const seccionDestinoId = await crearSeccion();

  await db.collection("auditoria_seccion").insertOne({
    socioId: new mongoose.Types.ObjectId(),
    tipo: "alta",
    seccionOrigenId: null,
    seccionDestinoId,
    asignacionCerradaId: null,
    asignacionAbiertaId: new mongoose.Types.ObjectId(),
    motivo: "inscripcion_nueva",
    creadoPor: adminDestino.usuarioId,
    fechaEvento: new Date(Date.now() - 190 * 24 * 60 * 60 * 1000),
  });

  await assertErrorJson(
    await pedirDelete(seccionDestinoId.toString(), adminDestino.token),
    409,
    "SECCION_CON_HISTORIAL",
    "2a) auditoría solo con seccionDestinoId",
  );
  assert.ok(
    await Seccion.findById(seccionDestinoId).lean(),
    "2a) auditoría seccionDestinoId: la sección sigue existiendo",
  );

  // 2b) Evento con seccionOrigenId (traslado de salida o baja).
  await limpiarEstado();
  const adminOrigen = await crearIdentidad("admin");
  const seccionOrigenId = await crearSeccion();

  await db.collection("auditoria_seccion").insertOne({
    socioId: new mongoose.Types.ObjectId(),
    tipo: "baja",
    seccionOrigenId,
    seccionDestinoId: null,
    asignacionCerradaId: new mongoose.Types.ObjectId(),
    asignacionAbiertaId: null,
    motivo: null,
    creadoPor: adminOrigen.usuarioId,
    fechaEvento: new Date(Date.now() - 190 * 24 * 60 * 60 * 1000),
  });

  await assertErrorJson(
    await pedirDelete(seccionOrigenId.toString(), adminOrigen.token),
    409,
    "SECCION_CON_HISTORIAL",
    "2b) auditoría solo con seccionOrigenId",
  );
  assert.ok(
    await Seccion.findById(seccionOrigenId).lean(),
    "2b) auditoría seccionOrigenId: la sección sigue existiendo",
  );

  console.log("OK 2 - auditoría sin asignaciones (destino y origen) -> 409 SECCION_CON_HISTORIAL");
}

// 3) Sección con actividad, en cualquier estado (D-36) -> 409, y la sección sigue.
async function probarSeccionConActividad(): Promise<void> {
  for (const estado of ["borrador", "publicada", "cerrada", "cancelada"] as const) {
    await limpiarEstado();
    const admin = await crearIdentidad("admin");
    const seccionId = await crearSeccion();
    await Actividad.create({
      titulo: `Actividad ${estado}`,
      secciones: [seccionId],
      creadoPor: admin.usuarioId,
      estado,
      fechaInicio: new Date(),
      fechaFin: new Date(Date.now() + 60_000),
    });

    await assertErrorJson(
      await pedirDelete(seccionId.toString(), admin.token),
      409,
      "SECCION_CON_HISTORIAL",
      `3) actividad en ${estado}`,
    );
    assert.ok(
      await Seccion.findById(seccionId).lean(),
      `3) actividad en ${estado}: la sección sigue existiendo`,
    );
  }
  console.log("OK 3 - sección con actividad (cuatro estados) -> 409 SECCION_CON_HISTORIAL");
}

// 4) Sección vacía -> 200, y Sesion, Asignacion y Seccion no tienen rastro de ella.
async function probarSeccionVacia(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const seccionId = await crearSeccion();

  const respuesta = await pedirDelete(seccionId.toString(), admin.token);
  assert.equal(respuesta.status, 200, `4) sección vacía: HTTP 200 (recibido ${respuesta.status})`);
  assert.equal(await respuesta.text(), "", "4) sección vacía: sin cuerpo");

  assert.equal(await Seccion.findById(seccionId).lean(), null, "4) sección vacía: Seccion sin rastro");
  assert.equal(
    await AsignacionSeccion.countDocuments({ seccionId }),
    0,
    "4) sección vacía: AsignacionSeccion sin rastro",
  );
  assert.equal(
    await Sesion.countDocuments({ usuarioId: admin.usuarioId, revocadaEn: null }),
    1,
    "4) sección vacía: la sesión del admin sigue intacta y sin rastro de sección",
  );
  console.log("OK 4 - sección vacía -> 200 sin cuerpo y sin rastro");
}

// 5) Sección inexistente e id inválido (abc) -> 404 SECCION_NO_ENCONTRADA.
async function probarInexistenteEIdInvalido(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const idInexistente = new mongoose.Types.ObjectId().toString();

  await assertErrorJson(
    await pedirDelete(idInexistente, admin.token),
    404,
    "SECCION_NO_ENCONTRADA",
    "5a) sección inexistente",
  );
  await assertErrorJson(
    await pedirDelete("abc", admin.token),
    404,
    "SECCION_NO_ENCONTRADA",
    "5b) id inválido (abc)",
  );
  console.log("OK 5 - sección inexistente e id inválido -> 404 SECCION_NO_ENCONTRADA");
}

// 6) Familia y responsable intentando borrar -> 403, y la sección sigue existiendo con los mismos datos.
async function probarRolesSinPermiso(): Promise<void> {
  await limpiarEstado();
  const seccionId = await crearSeccion();
  const antes = await Seccion.findById(seccionId).lean();
  assert.ok(antes, "6) la sección inicial existe");

  const familia = await crearIdentidad("familia");
  const responsable = await crearIdentidad("responsable");

  await assertErrorJson(
    await pedirDelete(seccionId.toString(), familia.token),
    403,
    "ROL_NO_AUTORIZADO",
    "6a) familia",
  );
  assert.deepStrictEqual(
    await Seccion.findById(seccionId).lean(),
    antes,
    "6a) familia: la sección sigue existiendo con los mismos datos",
  );

  await assertErrorJson(
    await pedirDelete(seccionId.toString(), responsable.token),
    403,
    "ROL_NO_AUTORIZADO",
    "6b) responsable",
  );
  assert.deepStrictEqual(
    await Seccion.findById(seccionId).lean(),
    antes,
    "6b) responsable: la sección sigue existiendo con los mismos datos",
  );

  console.log("OK 6 - familia y responsable -> 403 ROL_NO_AUTORIZADO y sección intacta");
}

// 7) Concurrencia: DELETE y alta de asignación a la vez sobre la misma sección.
async function probarConcurrenciaDeleteYAltaAsignacion(): Promise<void> {
  await limpiarEstado();
  const admin = await crearIdentidad("admin");
  const seccionId = await crearSeccion();
  const socioId = new mongoose.Types.ObjectId();

  const altaAsignacion = async (): Promise<"ok" | "fallo"> => {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async (tx) => {
        // Toma write-lock sobre la sección en la misma transacción para evitar write skew con DELETE.
        const seccion = await Seccion.findOneAndUpdate(
          { _id: seccionId },
          { $set: { updatedAt: new Date() } },
          { session: tx },
        ).lean();
        if (!seccion) throw new Error("SECCION_NO_ENCONTRADA");
        await AsignacionSeccion.create(
          [{ socioId, seccionId, fechaInicio: new Date(), fechaFin: null }],
          { session: tx },
        );
      });
      return "ok";
    } catch {
      return "fallo";
    } finally {
      await session.endSession();
    }
  };

  let marcarLlegoAlHueco!: () => void;
  const llegoAlHueco = new Promise<void>((resolve) => {
    marcarLlegoAlHueco = resolve;
  });
  let desbloquearBorrado!: () => void;
  const continuarBorrado = new Promise<void>((resolve) => {
    desbloquearBorrado = resolve;
  });

  let hookDisparado: boolean;
  // Punto de sincronización: pausar DELETE justo después de tieneReferencias y antes de deleteOne.
  establecerHookAntesDeBorrar(async () => {
    hookDisparado = true;
    marcarLlegoAlHueco();
    await continuarBorrado;
  });

  let resDelete: Response;
  let resAlta: "ok" | "fallo";
  try {
    const promesaDelete = pedirDelete(seccionId.toString(), admin.token);
    await llegoAlHueco;
    resAlta = await altaAsignacion();
    desbloquearBorrado();
    resDelete = await promesaDelete;
  } finally {
    establecerHookAntesDeBorrar(undefined);
    hookDisparado = false;
  }

  // Comprueba en el mismo proceso que el hook volvió a undefined y no se hereda.
  const otraSeccionId = await crearSeccion();
  const resSinHook = await pedirDelete(otraSeccionId.toString(), admin.token);
  assert.equal(resSinHook.status, 200, "7) borrado posterior sin hook debe devolver 200");
  assert.equal(hookDisparado, false, "7) el hook no debe dispararse tras el reset a undefined");

  const seccionDespues = await Seccion.findById(seccionId).lean();
  const asignacionesDespues = await AsignacionSeccion.countDocuments({ seccionId });

  const borro = resDelete.status === 200;
  const rechazoBorrado = resDelete.status === 409;
  assert.ok(
    borro || rechazoBorrado,
    `7) DELETE debe responder 200 o 409 (recibido ${resDelete.status})`,
  );
  assert.ok(
    !(borro && resAlta === "ok"),
    "7) nunca pueden triunfar a la vez DELETE 200 y alta de asignación",
  );
  assert.equal(
    borro,
    seccionDespues === null,
    "7) DELETE 200 exige que la sección no exista y 409 exige que siga existiendo",
  );

  if (seccionDespues !== null) {
    assert.equal(
      asignacionesDespues,
      1,
      "7) si la sección existe después, debe tener su asignación",
    );
  } else {
    assert.equal(
      asignacionesDespues,
      0,
      "7) si la sección no existe después, no debe haber ninguna asignación apuntando a ella",
    );
  }

  console.log(
    `OK 7 - concurrencia DELETE (${resDelete.status}) vs alta (${resAlta}): estado consistente`,
  );
}

try {
  console.log(`BD de pruebas: ${dbName}`);
  await Usuario.init();
  await Sesion.init();
  await Seccion.init();
  await AsignacionSeccion.init();
  await arrancarApp();

  await probarSeccionConAsignacionAbierta();
  await probarSeccionConAuditoriaSinAsignaciones();
  await probarSeccionConActividad();
  await probarSeccionVacia();
  await probarInexistenteEIdInvalido();
  await probarRolesSinPermiso();
  await probarConcurrenciaDeleteYAltaAsignacion();
} catch (err) {
  const mensaje = err instanceof Error ? (err.stack ?? err.message) : String(err);
  console.error(`FALLO - prueba-borrar-seccion\n${mensaje}`);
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
