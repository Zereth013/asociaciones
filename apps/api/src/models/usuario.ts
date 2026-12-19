import mongoose, { type Model } from "mongoose";

export type Rol = "admin" | "responsable" | "familia" | "socio";

export interface Usuario {
  email: string;
  passwordHash: string;
  rol: Rol;
  activo: boolean;
  emailVerificadoEn: Date | null;
  ultimoAcceso: Date | null;
}

const usuarioSchema = new mongoose.Schema<Usuario>(
  {
    // El servicio normaliza; el esquema es la red de seguridad (D-03).
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true },
    // Viene del servidor según el tipo de invitación, nunca del cliente.
    rol: {
      type: String,
      required: true,
      enum: ["admin", "responsable", "familia", "socio"],
    },
    activo: { type: Boolean, default: true },
    emailVerificadoEn: { type: Date, default: null },
    ultimoAcceso: { type: Date, default: null },
  },
  { timestamps: true, collection: "usuarios" },
);

usuarioSchema.index({ email: 1 }, { unique: true, name: "uq_usuario_email" });

export const Usuario =
  (mongoose.models.Usuario as Model<Usuario>) ??
  mongoose.model<Usuario>("Usuario", usuarioSchema);
