import mongoose, { type Model, type Types } from "mongoose";

export interface Seccion {
  // `_id` lo genera Mongoose, igual que en el resto de modelos.
  nombre: string;
  descripcion: string | null;
  responsableIds: Types.ObjectId[];
  activa: boolean;
  orden: number;
  createdAt: Date;
  updatedAt: Date;
}

const seccionSchema = new mongoose.Schema<Seccion>(
  {
    nombre: { type: String, required: true, trim: true },
    descripcion: { type: String, default: null, trim: true },
    // Fuente de verdad de qué responsable gestiona qué sección (D-33).
    responsableIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "Usuario",
      default: [],
    },
    activa: { type: Boolean, default: true },
    orden: { type: Number, required: true },
  },
  { timestamps: true, collection: "secciones" },
);

seccionSchema.index({ responsableIds: 1 }, { name: "idx_seccion_responsables" });
// Único: reordenar exige dos pasos con valor temporal o transacción (D-35 y pendientes).
seccionSchema.index({ orden: 1 }, { name: "uq_seccion_orden", unique: true });

export const Seccion =
  (mongoose.models.Seccion as Model<Seccion>) ??
  mongoose.model<Seccion>("Seccion", seccionSchema);
