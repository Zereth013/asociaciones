import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { esBdDe, nombreBdDesdeUri } from "../src/compartido/config/entornos.js";
import { OPCIONES_CONEXION } from "../src/compartido/db/indices.js";
import { inicializarModelos } from "../src/models/index.js";

/**
 * Política de índices con la API real (src/server.ts) en un proceso aparte.
 * Usa su propia base, derivada de la de pruebas, y la prepara con el driver para
 * que Mongoose no cree nada por adelantado.
 */
const uriPruebas = process.env.MONGODB_URI ?? "";
const base = nombreBdDesdeUri(uriPruebas);
assert.ok(esBdDe("test", base), `Negado: '${base}' no es una base de pruebas`);
const nombreBd = base.replace(/_pruebas(_rs)?$/, "_arranque_pruebas");
const uri = uriPruebas.replace(`/${base}`, `/${nombreBd}`);
const raiz = fileURLToPath(new URL("..", import.meta.url));

await mongoose.connect(uri, { ...OPCIONES_CONEXION, serverSelectionTimeoutMS: 5_000 });
const db = mongoose.connection.db!;
assert.equal(mongoose.connection.name, nombreBd);

const indicesDe = async (coleccion: string) =>
  (await db.collection(coleccion).indexes())
    .map((i) => i.name)
    .filter((n) => n !== "_id_")
    .sort();

async function puertoLibre(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });
}

function variables(extra: Record<string, string>): NodeJS.ProcessEnv {
  const entorno: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "test", MONGODB_URI: uri, ...extra };
  delete entorno.PUBLIC_URL;
  return entorno;
}

interface Api {
  url: string;
  salida: () => string;
  /** Resuelve con true si queda preparada, o false si el proceso termina antes. */
  preparada: Promise<boolean>;
  codigo: () => number | null;
  parar: () => Promise<void>;
}

async function arrancarApi(extra: Record<string, string> = {}): Promise<Api> {
  const puerto = await puertoLibre();
  const hijo = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: raiz,
    env: variables({ PORT: String(puerto), ...extra }),
  });
  let salida = "";
  const fin = new Promise<void>((resolve) => hijo.on("exit", () => resolve()));
  const preparada = new Promise<boolean>((resolve, reject) => {
    const limite = setTimeout(() => reject(new Error(`La API no respondió:\n${salida}`)), 30_000);
    const acabar = (valor: boolean) => {
      clearTimeout(limite);
      resolve(valor);
    };
    const leer = (trozo: Buffer) => {
      salida += trozo.toString();
      if (salida.includes("API preparada")) acabar(true);
    };
    hijo.stdout.on("data", leer);
    hijo.stderr.on("data", leer);
    hijo.on("exit", () => acabar(false));
  });
  preparada.catch(() => {});
  return {
    url: `http://127.0.0.1:${puerto}`,
    salida: () => salida,
    preparada,
    codigo: () => hijo.exitCode,
    parar: async () => {
      if (hijo.exitCode === null) hijo.kill();
      await fin;
    },
  };
}

/** Arranca, comprueba y detiene siempre la API. */
async function conApi(comprobar: (api: Api) => Promise<void>, extra?: Record<string, string>) {
  const api = await arrancarApi(extra);
  try {
    await comprobar(api);
  } finally {
    await api.parar();
  }
}

const correoRepetido = () =>
  db.collection("usuarios").insertMany([{ email: "a@ejemplo.com" }, { email: "a@ejemplo.com" }]);

try {
  // 1) Base nueva: se crean todos, también los de actividades.
  await db.dropDatabase();
  await conApi(async (api) => {
    assert.equal(await api.preparada, true, api.salida());
    assert.deepEqual(await indicesDe("usuarios"), ["uq_usuario_email"]);
    assert.deepEqual(await indicesDe("actividades"), ["idx_actividad_estado_fecha", "idx_actividad_secciones"]);
    await assert.rejects(correoRepetido(), /E11000/);
  });
  console.log("OK 1 - base nueva: índices creados");

  // 2) Índice equivalente con otro nombre (email_1): arranca y sigue protegiendo.
  await db.dropDatabase();
  await db.collection("usuarios").createIndex({ email: 1 }, { unique: true, name: "email_1" });
  await conApi(async (api) => {
    assert.equal(await api.preparada, true, api.salida());
    assert.equal((await fetch(`${api.url}/health`)).status, 200);
    assert.deepEqual(await indicesDe("usuarios"), ["email_1"]);
    await assert.rejects(correoRepetido(), /E11000/);
  });
  console.log("OK 2 - email_1: la API arranca y no lo sustituye");

  // 3) Índice de más: avisa y lo conserva.
  await db.collection("usuarios").createIndex({ rol: 1 }, { name: "indice_extra" });
  await conApi(async (api) => {
    assert.equal(await api.preparada, true, api.salida());
    assert.match(api.salida(), /usuarios\.indice_extra/);
    assert.deepEqual(await indicesDe("usuarios"), ["email_1", "indice_extra"]);
  });
  console.log("OK 3 - índice de más: avisa y no lo borra");

  // 4) Datos repetidos: no arranca, lo explica sin mostrar el dato y no toca los datos.
  await db.dropDatabase();
  await correoRepetido();
  await conApi(async (api) => {
    assert.equal(await api.preparada, false);
    assert.equal(api.codigo(), 1);
    assert.match(api.salida(), /usuarios\.uq_usuario_email.*DuplicateKey/);
    assert.doesNotMatch(api.salida(), /a@ejemplo\.com/);
  });
  assert.equal(await db.collection("usuarios").countDocuments(), 2);
  console.log("OK 4 - datos repetidos: no arranca");

  // 5) Mismo nombre sin unique: no arranca y no lo borra.
  await db.dropDatabase();
  await db.collection("usuarios").createIndex({ email: 1 }, { name: "uq_usuario_email" });
  await conApi(async (api) => {
    assert.equal(await api.preparada, false);
    assert.match(api.salida(), /incompatible/);
  });
  assert.deepEqual(await indicesDe("usuarios"), ["uq_usuario_email"]);
  console.log("OK 5 - índice incompatible: no arranca y no lo borra");

  // 6) Modo de producción ("exigir"): falla sin crear nada, y pasa cuando existen.
  await db.dropDatabase();
  await assert.rejects(inicializarModelos("exigir"), /Faltan índices: .*usuarios\.uq_usuario_email/);
  assert.deepEqual(await db.listCollections().toArray(), []);
  await inicializarModelos("crear");
  await inicializarModelos("exigir");
  console.log("OK 6 - modo exigir: no toca la base");

  // 7) Sin MongoDB: /health responde y /api da 503.
  await conApi(
    async (api) => {
      let salud = 0;
      for (let i = 0; i < 100 && salud !== 200; i++) {
        await new Promise((r) => setTimeout(r, 100));
        salud = await fetch(`${api.url}/health`).then(
          (r) => r.status,
          () => 0,
        );
      }
      assert.equal(salud, 200, api.salida());
      const login = await fetch(`${api.url}/api/auth/login`, { method: "POST" });
      assert.equal(login.status, 503);
      assert.equal(((await login.json()) as { code: string }).code, "SERVICIO_NO_DISPONIBLE");
    },
    { MONGODB_URI: `mongodb://127.0.0.1:1/${nombreBd}` },
  );
  console.log("OK 7 - sin MongoDB: /health 200 y /api 503");

  // 8) La herramienta: mostrar no cambia nada; crear y borrar solo si se pide.
  const herramienta = (...opciones: string[]) =>
    spawnSync(process.execPath, ["--import", "tsx", "src/herramientas/indices.ts", ...opciones], {
      cwd: raiz,
      env: variables({}),
      encoding: "utf8",
    });
  await db.dropDatabase();
  const mostrado = herramienta();
  assert.equal(mostrado.status, 0, mostrado.stderr);
  assert.match(mostrado.stdout, /falta: usuarios\.uq_usuario_email/);
  assert.deepEqual(await db.listCollections().toArray(), []);
  assert.match(herramienta("--crear").stdout, /coinciden con los modelos/);
  await db.collection("usuarios").createIndex({ rol: 1 }, { name: "indice_extra" });
  assert.equal(herramienta("--borrar", "usuarios._id_").status, 1);
  assert.equal(herramienta("--borrar", "usuarios.indice_extra").status, 0);
  assert.deepEqual(await indicesDe("usuarios"), ["uq_usuario_email"]);
  assert.equal(herramienta("--otra").status, 1);
  console.log("OK 8 - db:indices");
} finally {
  await db.dropDatabase();
  await mongoose.disconnect();
}
