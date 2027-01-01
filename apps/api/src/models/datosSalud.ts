import mongoose, { type Model, type Types } from "mongoose";

export interface DatosSalud {
  socioId: Types.ObjectId;
  alergiasAlimentarias: string;
  otrasAlergias: string;
  informacionMedica: string;
  medicacion: string;
  actualizadoPor: Types.ObjectId;
}

const datosSaludSchema = new mongoose.Schema<DatosSalud>(
  {
    socioId: { type: mongoose.Schema.Types.ObjectId, ref: "Socio", required: true },
    alergiasAlimentarias: { type: String, default: "" },
    otrasAlergias: { type: String, default: "" },
    informacionMedica: { type: String, default: "" },
    medicacion: { type: String, default: "" },
    actualizadoPor: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
  },
  { timestamps: true, collection: "datos_salud" },
);

// Un solo documento de salud por persona.
datosSaludSchema.index({ socioId: 1 }, { unique: true, name: "uq_salud_socio" });

export const DatosSalud =
  (mongoose.models.DatosSalud as Model<DatosSalud>) ?? mongoose.model<DatosSalud>("DatosSalud", datosSaludSchema);
