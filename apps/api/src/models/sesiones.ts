import mongoose, { type Types } from "mongoose";

export interface ISesion {
  usuarioId: Types.ObjectId;
  tokenHash: string;
  expiraEn: Date;
  revocadaEn: Date | null;
  ultimoUso: Date;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
}

const sesionSchema = new mongoose.Schema<ISesion>(
  {
    usuarioId: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
    tokenHash: { type: String, required: true },
    expiraEn: { type: Date, required: true },
    revocadaEn: { type: Date, default: null },
    ultimoUso: { type: Date, required: true },
    ip: { type: String, default: null, maxlength: 45 },
    userAgent: { type: String, default: null, maxlength: 255 },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: "sesiones" },
);

sesionSchema.index({ tokenHash: 1 }, { name: "uq_sesion_token_hash", unique: true });
// MEJORA 14: las sesiones caducadas, con su IP, no se borran nunca. Un índice TTL sobre expiraEn lo haría solo.
sesionSchema.index({ usuarioId: 1 }, { name: "idx_sesion_usuario" });

export const Sesion = mongoose.models.Sesion
  ? mongoose.model<ISesion>("Sesion")
  : mongoose.model<ISesion>("Sesion", sesionSchema);
