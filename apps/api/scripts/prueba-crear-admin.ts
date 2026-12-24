import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { after, beforeEach, test } from "node:test";
import argon2 from "argon2";
import { conectarBdPruebas, desconectarBd, reiniciarBdPruebas } from "./_db-pruebas.js";
import { AppError } from "../src/compartido/errores/index.js";
import { Usuario } from "../src/models/usuario.js";
import { crearAdministrador } from "../src/modulos/usuarios/index.js";
import { login } from "../src/servicios/login.js";

/** Primer administrador: la lógica (`modulos/usuarios`) y el comando (`herramientas/crear-admin.ts`). */
await conectarBdPruebas();
beforeEach(reiniciarBdPruebas);
after(desconectarBd);

const conCodigo = (codigo: string) => (err: unknown) => {
  assert.ok(err instanceof AppError, `debe ser un AppError, y es: ${String(err)}`);
  assert.equal(err.code, codigo);
  return true;
};

test("crea un administrador que puede iniciar sesión con la contraseña devuelta", async () => {
  const { email, password } = await crearAdministrador("ana@ejemplo.com");

  assert.equal(email, "ana@ejemplo.com");
  assert.ok(password.length >= 16, "la contraseña generada debe tener al menos 16 caracteres");

  const guardado = await Usuario.findOne({ email }).orFail().lean();
  assert.equal(guardado.rol, "admin");
  assert.equal(guardado.activo, true);
  assert.ok(guardado.passwordHash.startsWith("$argon2id$"), "se guarda el hash Argon2id, no la contraseña");

  const sesion = await login({ email, password });
  assert.equal(sesion.usuario.rol, "admin");
});

test("guarda el correo en minúsculas", async () => {
  const { email } = await crearAdministrador("Ana@Ejemplo.COM");

  assert.equal(email, "ana@ejemplo.com");
  assert.equal(await Usuario.countDocuments({ email: "ana@ejemplo.com" }), 1);
});

test("cada administrador recibe una contraseña distinta", async () => {
  const primero = await crearAdministrador("uno@ejemplo.com");
  const segundo = await crearAdministrador("dos@ejemplo.com");

  assert.notEqual(primero.password, segundo.password);
  assert.equal(await Usuario.countDocuments({ rol: "admin" }), 2);
});

test("rechaza un correo que no es un correo", async () => {
  await assert.rejects(crearAdministrador("esto-no-es-un-correo"), conCodigo("DATOS_INVALIDOS"));

  assert.equal(await Usuario.countDocuments(), 0);
});

test("si el correo ya existe, falla y no cambia la cuenta", async () => {
  const passwordHash = await argon2.hash("clave-de-la-familia", { type: argon2.argon2id });
  await Usuario.create({ email: "familia@ejemplo.com", passwordHash, rol: "familia", activo: true });

  await assert.rejects(crearAdministrador("Familia@ejemplo.com"), conCodigo("CORREO_DUPLICADO"));

  const usuarios = await Usuario.find().lean();
  assert.equal(usuarios.length, 1);
  assert.equal(usuarios[0].rol, "familia");
  assert.equal(usuarios[0].passwordHash, passwordHash);
});

// El comando se ejecuta como lo haría una persona, en otro proceso y contra la base de pruebas.
function ejecutarComando(...argumentos: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", "src/herramientas/crear-admin.ts", ...argumentos], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
    // Si no se desconecta de MongoDB, el proceso no termina nunca.
    timeout: 30_000,
  });
}

test("el comando muestra una contraseña que sirve para entrar", async () => {
  const resultado = ejecutarComando("ana@ejemplo.com");

  assert.equal(resultado.status, 0, resultado.stderr);
  const password = /Contraseña:\s+(\S+)/.exec(resultado.stdout)?.[1];
  assert.ok(password, `la salida debe tener una línea "Contraseña: ...". Salida:\n${resultado.stdout}`);
  await login({ email: "ana@ejemplo.com", password });
});

test("el comando termina con error si falta el correo o ya existe", async () => {
  const sinCorreo = ejecutarComando();
  assert.equal(sinCorreo.status, 1, "sin correo");
  assert.match(sinCorreo.stderr, /^Uso:/, "explica cómo se usa");

  await crearAdministrador("ana@ejemplo.com");
  const repetido = ejecutarComando("ana@ejemplo.com");

  assert.equal(repetido.status, 1, "correo repetido");
  assert.match(repetido.stderr, /^Ya existe una cuenta/, "dice el motivo, sin traza");
  assert.doesNotMatch(repetido.stdout, /Contraseña:/);
  assert.equal(await Usuario.countDocuments(), 1);
});
