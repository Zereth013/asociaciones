import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  MONGODB_URI: z.string().min(1),
  // Se usa para firmar la cookie de sesión (stateless). En producción debe ser
  // un valor largo y aleatorio; en dev/test hay un valor por defecto explícito.
  SESSION_SECRET: z.string().min(16).default("dev-only-session-secret-change-me"),
  // URL pública (opcional). Sirve para detectar configuraciones contradictorias.
  PUBLIC_URL: z.string().url().optional(),
}).superRefine((value, ctx) => {
  // Mitigación: si se despliega con NODE_ENV=production, el secreto no puede ser el de dev.
  if (value.NODE_ENV === "production" && value.SESSION_SECRET === "dev-only-session-secret-change-me") {
    ctx.addIssue({
      code: "custom",
      path: ["SESSION_SECRET"],
      message: "SESSION_SECRET debe definirse con un valor aleatorio en producción",
    });
  }
  // La cookie `secure` depende de NODE_ENV (production => Secure). Si la URL pública
  // es HTTPS pero NODE_ENV no es production, la cookie viajaría sin Secure: falla el arranque.
  if (value.NODE_ENV !== "production" && value.PUBLIC_URL?.startsWith("https://")) {
    ctx.addIssue({
      code: "custom",
      path: ["PUBLIC_URL"],
      message: "PUBLIC_URL es https:// pero NODE_ENV no es production; la cookie de sesión se emitiría sin Secure. Pon NODE_ENV=production o usa http:// en desarrollo.",
    });
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Configuración inválida:\n" + z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
