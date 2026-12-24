import { z } from "zod";
import { ENTORNOS, problemaDeBd } from "./entornos.js";

const envSchema = z
  .object({
    // Sin valor por defecto: olvidarlo no puede dejar la API en el modo menos seguro.
    NODE_ENV: z.enum(ENTORNOS, { error: "Obligatorio: development, test o production" }),
    PORT: z.coerce.number().int().positive().default(3000),
    MONGODB_URI: z.string().min(1),
    // URL pública (opcional). Sirve para detectar configuraciones contradictorias.
    PUBLIC_URL: z.string().url().optional(),
  })
  .superRefine((value, ctx) => {
    const problema = problemaDeBd(value.NODE_ENV, value.MONGODB_URI);
    if (problema) {
      ctx.addIssue({ code: "custom", path: ["MONGODB_URI"], message: problema });
    }
    // La cookie `secure` depende de NODE_ENV (production => Secure). Si la URL pública
    // es HTTPS pero NODE_ENV no es production, la cookie viajaría sin Secure: falla el arranque.
    if (value.NODE_ENV !== "production" && value.PUBLIC_URL?.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        path: ["PUBLIC_URL"],
        message:
          "PUBLIC_URL es https:// pero NODE_ENV no es production; la cookie de sesión se emitiría sin Secure. Pon NODE_ENV=production o usa http:// en desarrollo.",
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Configuración inválida:\n" + z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
