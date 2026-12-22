import mongoose, { type Model, type Types } from "mongoose";

export interface IActividad {
  titulo: string;
  descripcion: string | null;
  desarrollo: string | null;
  objetivos: string[];
  materiales: string[];
  lugar: string | null;
  fechaInicio: Date;
  fechaFin: Date;
  programa: {
    inicio: Date;
    fin: Date;
    titulo: string;
    responsableTexto: string | null;
  }[];
  secciones: Types.ObjectId[];
  creadoPor: Types.ObjectId;
  estado: "borrador" | "publicada" | "cerrada" | "cancelada";
  capacidadMaxima: number | null;
  edadMinima: number | null;
  edadMaxima: number | null;
  observaciones: string | null;
  evaluacion: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const bloqueProgramaSchema = new mongoose.Schema(
  {
    inicio: { type: Date, required: true },
    fin: { type: Date, required: true },
    titulo: { type: String, required: true, trim: true, maxlength: 150 },
    responsableTexto: { type: String, default: null, trim: true, maxlength: 120 },
  },
  { _id: false },
);

const actividadSchema = new mongoose.Schema<IActividad>(
  {
    titulo: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    descripcion: { type: String, default: null, trim: true, maxlength: 500 },
    desarrollo: { type: String, default: null, maxlength: 20000 },
    objetivos: {
      type: [{ type: String, maxlength: 300 }],
      default: [],
      validate: (v: string[]) => v.length <= 20,
    },
    materiales: {
      type: [{ type: String, maxlength: 200 }],
      default: [],
    },
    lugar: { type: String, default: null, trim: true, maxlength: 200 },
    fechaInicio: { type: Date, required: true },
    fechaFin: { type: Date, required: true },
    programa: {
      type: [bloqueProgramaSchema],
      default: [],
      validate: (v: unknown[]) => v.length <= 60,
    },
    secciones: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Seccion" }],
      required: true,
      validate: (v: unknown[]) => v.length >= 1,
    },
    creadoPor: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
    estado: {
      type: String,
      enum: ["borrador", "publicada", "cerrada", "cancelada"],
      default: "borrador",
    },
    capacidadMaxima: { type: Number, default: null, min: 0 },
    edadMinima: { type: Number, default: null, min: 0 },
    edadMaxima: { type: Number, default: null, min: 0 },
    observaciones: { type: String, default: null, maxlength: 1000 },
    evaluacion: { type: String, default: null, maxlength: 2000 },
  },
  { collection: "actividades", timestamps: true },
);

actividadSchema.index({ secciones: 1 }, { name: "idx_actividad_secciones" });
actividadSchema.index({ estado: 1, fechaInicio: 1 }, { name: "idx_actividad_estado_fecha" });

export const Actividad =
  (mongoose.models.Actividad as Model<IActividad>) ??
  mongoose.model<IActividad>("Actividad", actividadSchema);