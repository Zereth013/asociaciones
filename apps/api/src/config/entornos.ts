// Qué base de datos puede usar cada entorno (ADR 0002). Lo comparten la API y las
// pruebas. No lee variables ni conecta: se puede importar sin efectos.

export const ENTORNOS = ["development", "test", "production"] as const;
export type Entorno = (typeof ENTORNOS)[number];

// Lista explícita. Si hace falta otro nombre, se añade a propósito.
const SUFIJOS = {
  development: ["_desarrollo"],
  test: ["_pruebas", "_pruebas_rs"],
} as const;
// utilizamos 'as const' para que los tome como valores exactos y no solo como 3 strings genericos
//relacionamos cada entorno con el sufiho  permitidos para sus bases de datos
const SUFIJOS_RESERVADOS: readonly string[] = [...SUFIJOS.development, ...SUFIJOS.test];
                          //solo lectura
/**
 * Nombre de la base de una dirección MongoDB, o "" si no lo indica.
 * No usa `new URL`, que rechaza direcciones con varios servidores (`a:27017,b:27017`).
 */
export function nombreBdDesdeUri(uri: string): string {
  const coincidencia = /^mongodb(?:\+srv)?:\/\/[^/?]+\/([^?]*)/.exec(uri);
  return decodeURIComponent(coincidencia?.[1] ?? "");
}

export function esBdDe(entorno: "development" | "test", nombre: string): boolean {
  return SUFIJOS[entorno].some((sufijo) => nombre.endsWith(sufijo));
}

/**
 * Explica por qué la base no corresponde al entorno, o devuelve `undefined` si vale.
 * El mensaje solo incluye el nombre de la base: la dirección puede llevar contraseña.
 */
export function problemaDeBd(entorno: Entorno, uri: string): string | undefined {
  const nombre = nombreBdDesdeUri(uri);
  if (!nombre) {
    return "La dirección no indica el nombre de la base (mongodb://servidor:puerto/nombre).";
  }
  if (entorno === "production") {
    return SUFIJOS_RESERVADOS.some((sufijo) => nombre.endsWith(sufijo))
      ? `NODE_ENV=production no puede usar la base '${nombre}', que es de desarrollo o de pruebas.`
      : undefined;
  }
  return esBdDe(entorno, nombre)
    ? undefined
    : `NODE_ENV=${entorno} necesita una base que termine en ${SUFIJOS[entorno].join(" o ")}, no '${nombre}'.`;
}
