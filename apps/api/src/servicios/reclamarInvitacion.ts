import { createHash } from "node:crypto";
import argon2 from "argon2";
import mongoose, { type ClientSession, type Types } from "mongoose";
import { z } from "zod";
import { Invitacion } from "../models/invitacion.js";
import { Socio } from "../models/socio.js";
import { Tutor } from "../models/tutor.js";
import { Usuario, type Rol } from "../models/usuario.js";
import { AppError } from "../compartido/errores/index.js";

// Exportado para pruebas de integración: mapea un E11000 real del driver.
export function clasificarErrorDuplicadoReclamo(err: mongoose.mongo.MongoServerError): AppError {
  // Duplicado por carrera. La transacción se revierte: si la invitación era
  // la de esta tentativa, vuelve a pendiente. Distinguimos por índice para no
  // ocultar bugs: solo mapeamos conflictos conocidos y reintentables.
  const patron: unknown = err.keyPattern;
  const keys = patron && typeof patron === "object" ? patron : {};
  if (Object.prototype.hasOwnProperty.call(keys, "email")) {
    // Dos transacciones intentaron crear la misma cuenta (usuarios.email).
    // Mismo tratamiento para el cliente (reintentar), código distinto para logs/tests.
    return new AppError("CORREO_DUPLICADO", 409, "El correo ya está registrado; vuelve a intentarlo");
  }
  // E11000 de otro índice (p. ej. tutores.usuarioId) => hueco de lógica; no
  // se convierte en 409 bonito para no ocultar el bug.
  return new AppError("ERROR_INTERNO", 500, "Conflicto interno no esperado al reclamar la invitación");
}

const entrada = z.object({
  token: z.string().min(1),
  email: z.email(),
  password: z.string().min(8).max(128),
  datosTutor: z.object({
    nombre: z.string().trim().min(1),
    apellidos: z.string().trim().optional(),
    telefono: z.string().trim().optional(),
  }),
});

const sha256 = (valor: string) => createHash("sha256").update(valor).digest("hex");
const hashPassword = (password: string) => argon2.hash(password, { type: argon2.argon2id });
const verificarPassword = (hash: string, password: string) => argon2.verify(hash, password);

const ROL_TUTOR: Rol = "familia"; // lo decide el servidor, nunca el cliente
const MAX_INTENTOS_FALLIDOS = 5;
const MSG_INVITACION = "Invitación no válida, ya usada o expirada";
const MSG_CUENTA = "Esta cuenta no puede usarse para esta invitación";

// Se llama cuando falla la contraseña o el correo no es el de destino. La escritura va fuera de la
// transacción a propósito: aunque lancemos el error, el contador persiste.
// Así un enlace válido no permite probar contraseñas ni correos sin límite.
async function registrarIntentoFallido(invitacionId: Types.ObjectId): Promise<void> {
  // El incremento y la cancelación van en LA MISMA operación atómica.
  // Calcular el umbral fuera permitiría que dos fallos concurrentes leyeran
  // el mismo valor inicial y se saltaran la cancelación.
  const actualizada = await Invitacion.findOneAndUpdate(
    { _id: invitacionId, estado: "pendiente", expiraEn: { $gt: new Date() } },
    [
      {
        $set: {
          intentosFallidos: { $add: [{ $ifNull: ["$intentosFallidos", 0] }, 1] },
          estado: {
            $cond: [
              {
                $gte: [{ $add: [{ $ifNull: ["$intentosFallidos", 0] }, 1] }, MAX_INTENTOS_FALLIDOS],
              },
              "cancelada",
              "$estado",
            ],
          },
        },
      },
    ],
    { updatePipeline: true, returnDocument: "after" },
  );
  if (!actualizada) {
    // Otro reclamo la consumió o canceló mientras tanto: mensaje uniforme.
    throw new AppError("INVITACION_NO_VALIDA", 409, MSG_INVITACION);
  }
}

export async function reclamarInvitacion(input: unknown) {
  let session: ClientSession | undefined;

  try {
    // 1) Validar antes de tocar la BD: un dato inválido es 400, no 500.
    const { token, email, password, datosTutor } = entrada.parse(input);
    const correo = email.trim().toLowerCase();
    const tokenHash = sha256(token); // barato: fuera de la transacción

    // 2) Filtro previo del token. La cuenta NO se busca hasta aquí:
    //    con un token falso no se hace ningún cálculo de contraseña.
    //    Es solo un filtro; la garantía atómica sigue siendo findOneAndUpdate.
    const invitacionPrevia = await Invitacion.findOne({
      tokenHash,
      estado: "pendiente",
      expiraEn: { $gt: new Date() },
    }).lean();
    if (!invitacionPrevia) {
      throw new AppError("INVITACION_NO_VALIDA", 409, MSG_INVITACION);
    }

    // Si la invitación es para un correo concreto, solo ese puede usarla (D-38).
    // Se responde igual que ante un enlace caducado: quien lo tenga sin ser su
    // destinatario no debe saber que sirve para otra persona.
    const destino = invitacionPrevia.emailDestino;
    if (destino != null && destino !== correo) {
      await registrarIntentoFallido(invitacionPrevia._id);
      throw new AppError("INVITACION_NO_VALIDA", 409, MSG_INVITACION);
    }

    // 3) Resolver la cuenta FUERA de la transacción: argon2 es lento.
    const usuarioPrevio = await Usuario.findOne({ email: correo }).lean();
    let hashPrecalculado: string | undefined;

    if (usuarioPrevio) {
      // Contraseña PRIMERO. Quien no la conoce recibe siempre el mismo error,
      // sin saber si el correo existe, qué rol tiene o si está desactivado.
      if (!(await verificarPassword(usuarioPrevio.passwordHash, password))) {
        await registrarIntentoFallido(invitacionPrevia._id);
        throw new AppError("CREDENCIALES_NO_VALIDAS", 401, "Correo o contraseña incorrectos");
      }
      // Esta información solo la ve quien ha acertado con la contraseña.
      if (!usuarioPrevio.activo || usuarioPrevio.rol !== ROL_TUTOR) {
        throw new AppError("CUENTA_NO_VINCULABLE", 409, MSG_CUENTA);
      }
    } else {
      // Cuenta nueva: también se ejecuta argon2, así que el tiempo no revela
      // si el correo ya existía.
      hashPrecalculado = await hashPassword(password);
    }

    session = await mongoose.startSession();

    // withTransaction reintenta TransientTransactionError. El callback puede
    // ejecutarse varias veces: NO hay efectos externos aquí (ni correos).
    return await session.withTransaction(async (tx) => {
      // 1) Reclamo atómico POR TOKEN, primera operación de la transacción.
      //    new:false devuelve el documento anterior, con socioId, sin ventana
      //    entre marcar como usada y leer a qué socio pertenece.
      const invitacion = await Invitacion.findOneAndUpdate(
        // El correo se vuelve a exigir aquí: el filtro previo no es atómico.
        { tokenHash, estado: "pendiente", expiraEn: { $gt: new Date() }, emailDestino: { $in: [null, correo] } },
        { $set: { estado: "usada", usadaEn: new Date() } },
        // `returnDocument: "before"` es el equivalente no obsoleto a `new: false`.
        { session: tx, returnDocument: "before" },
      );
      if (!invitacion) {
        throw new AppError("INVITACION_NO_VALIDA", 409, MSG_INVITACION);
      }

      // 2) El socio lo dice la invitación, nunca el cliente.
      const socio = await Socio.findOne({
        _id: invitacion.socioId,
        estado: { $ne: "baja" },
      }).session(tx);
      if (!socio) {
        throw new AppError("SOCIO_NO_DISPONIBLE", 409, "El socio no existe o está de baja");
      }

      // 3) Reutilizar o crear la cuenta. No repetimos argon2 dentro de la tx.
      const usuarioEncontrado = await Usuario.findOne({ email: correo }).session(tx);
      let usuario: NonNullable<typeof usuarioEncontrado>;

      if (usuarioEncontrado) {
        // Relectura barata: el admin pudo cambiar el estado mientras tanto.
        if (!usuarioEncontrado.activo || usuarioEncontrado.rol !== ROL_TUTOR) {
          throw new AppError("CUENTA_NO_VINCULABLE", 409, MSG_CUENTA);
        }
        if (!usuarioPrevio) {
          // Dos invitaciones para el mismo correo nuevo: la otra transacción
          // ganó y creó la cuenta. La nuestra se revierte y la invitación
          // vuelve a pendiente; el reintento toma la rama de cuenta existente.
          throw new AppError("CONFLICTO_RECLAMO", 409, "El reclamo entró en conflicto; vuelve a intentarlo");
        }
        usuario = usuarioEncontrado;
      } else {
        if (!hashPrecalculado) {
          throw new AppError("ERROR_INTERNO", 500, "Falta el hash de la contraseña");
        }
        const [creado] = await Usuario.create(
          [
            {
              email: correo,
              passwordHash: hashPrecalculado,
              rol: ROL_TUTOR,
              activo: true,
              emailVerificadoEn: null, // deuda condicionada en README
            },
          ],
          { session: tx },
        );
        usuario = creado;
      }

      // 4) Perfil por cuenta. La vinculación se comprueba en socios.tutores,
      //    no en tutores (D-04). Decisión cerrada: la invitación se consume
      //    aunque el tutor ya estuviera vinculado; el resultado lo refleja
      //    yaVinculado para no dejar la invitación en un estado ambiguo.
      const tutorPrevio = await Tutor.findOne({ usuarioId: usuario._id }).session(tx);
      const yaVinculado = tutorPrevio
        ? Boolean(await Socio.exists({ _id: socio._id, tutores: tutorPrevio._id }).session(tx))
        : false;

      // 5) Whitelist explícita: nada del cliente entra directamente.
      let perfil: NonNullable<typeof tutorPrevio>;
      if (tutorPrevio) {
        perfil = tutorPrevio;
      } else {
        const { nombre, apellidos, telefono } = datosTutor;
        const [creado] = await Tutor.create([{ usuarioId: usuario._id, nombre, apellidos, telefono }], { session: tx });
        perfil = creado;
      }

      // 6) $addToSet con session, sobre el socio de la invitación.
      const vinculacion = await Socio.updateOne(
        { _id: socio._id, estado: { $ne: "baja" } },
        { $addToSet: { tutores: perfil._id } },
        { session: tx },
      );
      if (vinculacion.matchedCount !== 1) {
        throw new AppError("SOCIO_NO_DISPONIBLE", 409, "El socio dejó de estar disponible");
      }

      // Decisión (punto 3): mantenemos el reclamo atómico como PRIMERA
      // operación. usuarioVinculadoId no existe hasta resolver la cuenta,
      // así que se escribe aquí, en una segunda operación de la MISMA
      // transacción. No es idempotencia ante reintentos del callback: si un
      // error transitorio aborta antes del commit, MongoDB revierte TODAS las
      // escrituras de la tentativa y withTransaction vuelve a ejecutar el
      // callback desde el principio (la invitación aparece pendiente otra vez).
      // El caso "commit con resultado desconocido" lo reintenta el driver como
      // commit, no como callback; eso no está demostrado aquí con failpoint.
      const vinculada = await Invitacion.updateOne(
        { _id: invitacion._id, estado: "usada", usuarioVinculadoId: null },
        { $set: { usuarioVinculadoId: usuario._id } },
        { session: tx },
      );
      if (vinculada.matchedCount !== 1) {
        throw new AppError("ERROR_INTERNO", 500, "No se pudo registrar la cuenta vinculada");
      }

      // Sin passwordHash en la respuesta.
      return {
        usuario: { _id: usuario._id, email: usuario.email },
        tutorId: perfil._id,
        yaVinculado,
        anadidoAhora: vinculacion.modifiedCount === 1,
      };
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      throw new AppError("DATOS_INVALIDOS", 400, "Datos de entrada no válidos");
    }
    if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) {
      throw clasificarErrorDuplicadoReclamo(err);
    }
    throw err;
  } finally {
    await session?.endSession();
  }
}
