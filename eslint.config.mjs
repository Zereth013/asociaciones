import js from "@eslint/js";
import angular from "angular-eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import globals from "globals";
import ts from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "**/dist/**",
    "**/.angular/**",
    // Ejercicios locales que no están en git (ver .gitignore).
    "apps/api/scripts/*.mjs",
    "apps/api/scripts/verificar_indice.ts",
    // Archivos de una herramienta local, fuera de git.
    ".github/modernize/**",
  ]),
  {
    files: ["**/*.ts"],
    // Las reglas "type checked" usan los tipos de TypeScript, no solo el texto del archivo.
    extends: [js.configs.recommended, ts.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // `test()` de node:test devuelve una promesa que no hace falta esperar.
      "@typescript-eslint/no-floating-promises": [
        "error",
        { allowForKnownSafeCalls: [{ from: "package", name: "test", package: "node:test" }] },
      ],
    },
  },
  { files: ["apps/api/**/*.ts"], languageOptions: { globals: globals.node } },
  // En las pruebas hay dobles `async` sin `await` porque deben devolver una promesa.
  { files: ["apps/api/scripts/**/*.ts"], rules: { "@typescript-eslint/require-await": "off" } },
  {
    files: ["apps/web/**/*.ts"],
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["apps/web/**/*.html"],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
  },
  // Al final: desactiva las reglas de estilo, que son cosa de Prettier.
  prettier,
);
