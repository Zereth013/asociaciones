import mongoose, { type Model, type Types } from "mongoose";

export type EstadoInvitacion = "pendiente" | "usada" | "expirada" | "cancelada";

export interface Invitacion {
  socioId: Types.ObjectId;
  tokenHash: string;
  emailDestino?: string | null;
  estado: EstadoInvitacion;
  creadoPor: Types.ObjectId;
  expiraEn: Date;
  intentosFallidos: number;
  usadaEn?: Date | null;
  usuarioVinculadoId?: Types.ObjectId | null;
}

const invitacionSchema = new mongoose.Schema<Invitacion>(
  {
    // La invitación manda sobre el socio; el cliente nunca aporta socioId.
    socioId: { type: mongoose.Schema.Types.ObjectId, ref: "Socio", required: true },
    // Solo se guarda SHA-256 del token; el token viaja en el fragmento del enlace.
    tokenHash: { type: String, required: true },
    emailDestino: { type: String, lowercase: true, trim: true, default: null },
    estado: {
      type: String,
      required: true,
      enum: ["pendiente", "usada", "expirada", "cancelada"],
      default: "pendiente",
    },
    creadoPor: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
    expiraEn: { type: Date, required: true },
    // Se incrementa fuera de la transacción cuando falla la contraseña.
    intentosFallidos: { type: Number, default: 0, min: 0 },
    usadaEn: { type: Date, default: null },
    // La cuenta que reclamó: en el segundo hijo la cuenta ya existía.
    usuarioVinculadoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Usuario",
      default: null,
    },
  },
  { timestamps: true, collection: "invitaciones" },
);

invitacionSchema.index({ tokenHash: 1 }, { unique: true, name: "uq_invitacion_token" });

export const Invitacion =
  (mongoose.models.Invitacion as Model<Invitacion>) ??
  mongoose.model<Invitacion>("Invitacion", invitacionSchema);
