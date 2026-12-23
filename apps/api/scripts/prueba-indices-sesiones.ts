import assert from "node:assert/strict";
import { conectarBdPruebas, desconectarBd } from "./_db-pruebas.js";
import { Sesion } from "../src/models/sesiones.js";

const { db, dbName } = await conectarBdPruebas();

try {
  await Sesion.init();
  const indexes = await db.collection("sesiones").indexes();

  console.log(`BD de pruebas: ${dbName}`);
  console.log("db.sesiones.getIndexes():");
  console.log(JSON.stringify(indexes, null, 2));

  const tokenHashIndex = indexes.find((index) => index.name === "uq_sesion_token_hash");
  assert.deepStrictEqual(tokenHashIndex?.key, { tokenHash: 1 });
  assert.strictEqual(tokenHashIndex?.unique, true);

  const usuarioIndex = indexes.find((index) => index.name === "idx_sesion_usuario");
  assert.deepStrictEqual(usuarioIndex?.key, { usuarioId: 1 });
  assert.ok(
    indexes.every((index) => index.expireAfterSeconds === undefined),
    "sesiones no debe tener índice TTL",
  );
} finally {
  await desconectarBd();
}
