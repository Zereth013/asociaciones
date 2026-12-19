# asociaciones

Foundation for a management platform for associations, inspired by a local scout group. Personal project, currently in progress.

> **Status:** architecture and local development setup are in place. Domain features are the next step.

## What is implemented

- npm workspaces monorepo: `apps/web` (Angular 22) and `apps/api` (Express 5 + TypeScript).
- Zod-validated environment configuration (`NODE_ENV`, `PORT`, `MONGODB_URI`).
- MongoDB connection through Mongoose with retry on startup.
- `GET /health` endpoint.
- Docker Compose definition for MongoDB 8.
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

Requirements: Node.js, npm, and either Docker or a local MongoDB instance.

```bash
cp apps/api/.env.example apps/api/.env
docker compose up -d
npm install
npm run dev --workspace apps/api
npm start --workspace apps/web
```

The API listens on `http://localhost:3000` and the web app on `http://localhost:4200`. If MongoDB runs locally instead of Docker, keep `MONGODB_URI=mongodb://127.0.0.1:27017/asociaciones`; with Docker Compose use port `27018`, as noted in `.env.example`.

The API development command loads `apps/api/.env`; standalone integration scripts require `MONGODB_URI` in the current terminal. From `apps/api`, PowerShell users can point them at a test database with `$env:MONGODB_URI = "mongodb://127.0.0.1:27017/asociaciones_pruebas"`. In PowerShell, use `curl.exe` to invoke curl because `curl` is an alias for `Invoke-WebRequest`.

The Angular workspace is at the repository root, so `ng serve` also works when started from `apps/api`.

<!-- TODO: add a screenshot of the landing page under docs/screenshots/ -->

## Decisions and next steps

- Decision: modular monolith with clear module boundaries. Microservices were considered and deferred; see the ADR.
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

**Logout:** `POST /api/auth/logout` borra la cookie. Sesión sin estado en servidor: una copia robada sigue siendo válida hasta caducar. Limitación aceptada para el MVP.

**Limitación conocida:** el tiempo de respuesta difiere ligeramente según exista la cuenta, aunque ambos casos ejecutan argon2. Aceptada, igual que en el reclamo.

**Nota de desarrollo (cookie `Secure`):** `Secure` hace que la cookie solo viaje por HTTPS; en `http://localhost` muchos navegadores no la guardarán. En desarrollo (`NODE_ENV !== "production"`) la cookie se emite sin `Secure` para poder probar en local; en producción `Secure` es obligatorio. Esto queda condicionado por entorno, no hardcodeado.
