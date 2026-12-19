import mongoose, { type Model, type Types } from "mongoose";

export type EstadoSocio = "prueba" | "activo" | "baja";

export interface Socio {
  usuarioId?: Types.ObjectId | null;
  tutores: Types.ObjectId[];
  nombre: string;
  apellidos?: string;
  fechaNacimiento?: Date;
  estado: EstadoSocio;
  fechaAlta: Date;
  fechaFinPrueba?: Date | null;
}

const socioSchema = new mongoose.Schema<Socio>(
  {
    usuarioId: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", default: null },
    // Única fuente de verdad de la relación tutor-socio (D-04).
    tutores: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Tutor" }],
      default: [],
    },
    nombre: { type: String, required: true, trim: true },
    apellidos: { type: String, trim: true },
    fechaNacimiento: { type: Date },
    estado: {
      type: String,
      required: true,
      enum: ["prueba", "activo", "baja"],
      default: "prueba",
    },
    fechaAlta: { type: Date, required: true, default: Date.now },
    fechaFinPrueba: { type: Date, default: null },
  },
  { timestamps: true, collection: "socios" },
);

export const Socio =
  (mongoose.models.Socio as Model<Socio>) ??
  mongoose.model<Socio>("Socio", socioSchema);
