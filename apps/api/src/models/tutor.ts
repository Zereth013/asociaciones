import mongoose, { type Model, type Types } from "mongoose";

export interface Tutor {
  usuarioId: Types.ObjectId;
  nombre: string;
  apellidos?: string;
  telefono?: string;
}

const tutorSchema = new mongoose.Schema<Tutor>(
  {
    usuarioId: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
    nombre: { type: String, required: true, trim: true },
    apellidos: { type: String, trim: true },
    telefono: { type: String, trim: true },
    // Sin socioId: la relación vive en socios.tutores (D-04).
    // Sin activo: la revocación se gestiona solo con usuarios.activo.
  },
  { timestamps: true, collection: "tutores" },
);

// Un adulto = un perfil, aunque tenga varios hijos.
tutorSchema.index({ usuarioId: 1 }, { unique: true, name: "uq_tutor_usuario" });

export const Tutor =
  (mongoose.models.Tutor as Model<Tutor>) ??
  mongoose.model<Tutor>("Tutor", tutorSchema);
