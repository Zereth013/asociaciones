import mongoose, { type Model, type Types } from "mongoose";

export interface AsignacionSeccion {
  socioId: Types.ObjectId;
  seccionId: Types.ObjectId;
  fechaInicio: Date;
  fechaFin?: Date | null;
}

const asignacionSeccionSchema = new mongoose.Schema<AsignacionSeccion>(
  {
    socioId: { type: mongoose.Schema.Types.ObjectId, ref: "Socio", required: true },
    seccionId: { type: mongoose.Schema.Types.ObjectId, ref: "Seccion", required: true },
    fechaInicio: { type: Date, required: true },
    fechaFin: { type: Date, default: null },
  },
  { collection: "asignaciones_seccion" },
);

// Solo puede haber una asignación abierta por socio+sección.
// Las cerradas (fechaFin con date) pueden repetirse: otro alta, no un traslado.
asignacionSeccionSchema.index(
  { socioId: 1, seccionId: 1 },
  {
    name: "uq_asignacion_abierta",
    unique: true,
    partialFilterExpression: { fechaFin: null },
  },
);

export const AsignacionSeccion =
  (mongoose.models.AsignacionSeccion as Model<AsignacionSeccion>) ??
  mongoose.model<AsignacionSeccion>("AsignacionSeccion", asignacionSeccionSchema);
