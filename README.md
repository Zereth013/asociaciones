# asociaciones

Foundation for a management platform for associations, inspired by a local scout group. Personal project, currently in progress.

> **Status:** architecture and local development setup are in place. Domain features are the next step.

## What is implemented

- npm workspaces monorepo: `apps/web` (Angular 22) and `apps/api` (Express 5 + TypeScript).
- Zod-validated environment configuration (`NODE_ENV`, `PORT`, `MONGODB_URI`, `PUBLIC_URL`). `NODE_ENV` is required and the database name must match it, or the API does not start (see [ADR 0002](docs/adr/0002-entornos-y-portabilidad.md)).
- MongoDB connection through Mongoose with retry on startup.
- `GET /health` endpoint.
- Docker Compose definition for MongoDB 9.0.9: a development server and a separate test server, each a single-node replica set.
- Architectural decision record: [modular monolith over microservices](docs/adr/0001-monolito-modular.md).

## Stack

TypeScript · Angular · Node.js · Express · MongoDB · Mongoose · Zod · Docker Compose

## Structure

```text
.
├── apps/
│   ├── api/    # Express API: app, server, config validation, database
│   └── web/    # Angular application
├── docs/adr/   # Architecture decision records
└── docker-compose.yml
```

## Run locally

Requirements: Node.js 24 (24.15 or later), npm 11, and Docker with Docker Compose.

```bash
cp apps/api/.env.example apps/api/.env
docker compose up -d --wait
npm install
npm run dev --workspace apps/api
npm start --workspace apps/web
```

The API listens on `http://localhost:3000` and the web app on `http://localhost:4200`. MongoDB runs in Docker (`docker compose up -d --wait`): the development database listens on port `27018` as replica set `rs0`, as set in `.env.example`. A standalone MongoDB is not enough, because claiming invitations and deleting sections use transactions.

The API development command loads `apps/api/.env`. In PowerShell, use `curl.exe` to invoke curl because `curl` is an alias for `Invoke-WebRequest`.

Development data lives in a Docker volume; `docker compose down -v` deletes it. Persistence, backups and restore are described in [docs/operacion/mongodb.md](docs/operacion/mongodb.md) (in Spanish).

The Angular workspace is in `apps/web`: run Angular CLI commands from that folder (for example `npx ng serve`), or use the npm scripts with `--workspace apps/web`.

<!-- TODO: add a screenshot of the landing page under docs/screenshots/ -->

## Tests

```bash
docker compose up -d --wait
npm test
npm run typecheck --workspace apps/api
```

`npm test` runs the API integration tests, one file at a time, and then the web unit tests. The API tests need MongoDB; the web tests do not. The test runner does not check types, which is what `typecheck` does.

**The API tests delete all data in the database they use.** They read `apps/api/.env.pruebas`, which points at `mongo-pruebas` (port `27019`, data kept in memory), and refuse any database whose name does not end in `_pruebas`. Variables already set in your terminal take precedence over that file.

To run a single API test, from `apps/api`: `node --env-file=.env.pruebas --import tsx scripts/prueba-logout.ts`.

## Code style

```bash
npm run lint          # ESLint, for the whole repository
npm run format        # rewrite files with Prettier
npm run format:check  # check the format without writing
```

The shared settings are in `eslint.config.mjs`, `.prettierrc.json` and `.editorconfig`. `.gitattributes` keeps LF line endings on every system, including Windows.

## Continuous integration

On every push and pull request, GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) installs from the lockfile on a clean Linux machine, checks format, lint and types, builds both apps and runs `npm test` against `mongo-pruebas`. It needs no secrets.

## Decisions and next steps

- Decision: modular monolith with clear module boundaries. Microservices were considered and deferred; see the ADR.
- **D-31 — Sesiones:** en un login correcto se crea un documento en `sesiones` solo después de verificar la contraseña y que la cuenta esté activa. La cookie `sid` contiene el token aleatorio de 256 bits en claro; en BD se guarda solo su hash SHA-256. La sesión se persiste antes de emitir `Set-Cookie` y responder: si falla la escritura, el login devuelve 500 sin cookie. Caduca a las 24 horas y no se renueva. Normalmente se registra la IP cuando está disponible (campo opcional, máximo 45 caracteres) y el user agent si se envía (máximo 255). El middleware de rutas protegidas comprueba en cada petición que la sesión siga vigente, no esté revocada y que el usuario siga activo; así, desactivar una cuenta tiene efecto en la siguiente petición protegida. Si la sesión se guarda pero falla el envío de la respuesta al cliente, puede quedar una sesión huérfana hasta caducar; sin el token no se puede usar.
- **Configuración de firma:** no se valida un secreto de firma en producción porque las sesiones ya no se firman. La guarda de arranque vigente rechaza `PUBLIC_URL` HTTPS con `NODE_ENV` distinto de `production`, para asegurar que la cookie use `Secure`.
- **D-32 — `requiereSesion`:**
  - Cookie ausente o token inexistente, sesión caducada/revocada, o usuario inactivo/inexistente: mismo `401` y mismo cuerpo `{"code":"SESION_NO_VALIDA","message":"Sesión no válida"}`.
  - `cookie-parser` se monta antes del middleware. Se calcula SHA-256 del token, se busca la sesión vigente y después se consulta el usuario; son dos consultas por petición protegida, aceptables para el volumen del grupo. El rol se lee de la BD en cada petición.
  - En el MVP no se actualiza `ultimoUso`; se añadirá cuando exista un caso concreto.
  - Se adjunta a la petición solo `_id`, `rol` y `sesionId`; no el documento Mongoose del usuario.
- **Logout y fallo de BD:** si la revocación en `sesiones` falla, el logout responde `200`, borra la cookie y deja constancia del error; la sesión permanece vigente en el servidor hasta que caduque (24 h). Quien conserve el token podría seguir autenticándose hasta entonces. Se acepta en el MVP y se revisaría si aparece un caso que exija revocación inmediata.
- **Pendiente de privacidad:** actualizar la política para indicar que se guardan IP y user agent en sesiones y definir su plazo de conservación.
- Next: domain models and endpoints, API integration in the web app, automated tests.

## API error codes (reclamo de invitación)

| Código | HTTP | ¿Reintentar? | Significado |
| --- | ---: | --- | --- |
| `CONFLICTO_RECLAMO` | 409 | Sí | La transacción perdió una carrera por la invitación/cuenta (caso reintentable). El cliente reintenta con la misma invitación. |
| `CORREO_DUPLICADO` | 409 | Sí | E11000 en `usuarios.email` (dos transacciones intentaron crear la misma cuenta). Mismo tratamiento para el cliente (reintentar), código distinto para logs/tests. |

Nota: un E11000 de otro índice (p. ej. `tutores.usuarioId`) **no** se mapea a 409: se devuelve `500` (`ERROR_INTERNO`) para no ocultar un hueco de lógica. Se distingue por `err.keyPattern` (objeto del driver), no por el texto del mensaje.

## Contrato: `POST /api/auth/login`

**Entrada:** JSON con `email` (formato válido) y `password` (8 a 128 caracteres). Validación con zod antes de tocar la base de datos.

**Éxito (200):** datos mínimos `_id`, `email` y `rol`. Cookie `httpOnly`, `Secure`, `SameSite=Strict`, caducidad de 24 horas, sin renovación. Nunca se devuelven el token en el cuerpo ni el `passwordHash`.

**Errores:**

| Situación | Código | HTTP | Mensaje |
|---|---|---|---|
| Entrada no válida | `DATOS_INVALIDOS` | 400 | Datos de entrada no válidos |
| Credenciales incorrectas o cuenta inexistente | `CREDENCIALES_NO_VALIDAS` | 401 | Correo o contraseña incorrectos |
| Contraseña correcta, cuenta desactivada | `CUENTA_DESACTIVADA` | 403 | Tu cuenta está desactivada; contacta con la asociación |

**Orden de comprobación:** 1) validar entrada; 2) buscar cuenta; 3) verificar contraseña (con argon2 también si la cuenta no existe); 4) si la contraseña es correcta, comprobar `activo`. Nunca se revela el estado de la cuenta a quien no acierta la contraseña.

**Logout:** `POST /api/auth/logout` borra la cookie. El marcado de `revocadaEn` en BD queda pendiente de implementar junto con la autenticación de rutas protegidas.

**Limitación conocida:** el tiempo de respuesta difiere ligeramente según exista la cuenta, aunque ambos casos ejecutan argon2. Aceptada, igual que en el reclamo.

**Nota de desarrollo (cookie `Secure`):** `Secure` hace que la cookie solo viaje por HTTPS; en `http://localhost` muchos navegadores no la guardarán. En desarrollo (`NODE_ENV !== "production"`) la cookie se emite sin `Secure` para poder probar en local; en producción `Secure` es obligatorio. Esto queda condicionado por entorno, no hardcodeado.
