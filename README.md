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

<!-- TODO: add a screenshot of the landing page under docs/screenshots/ -->

## Decisions and next steps

- Decision: modular monolith with clear module boundaries. Microservices were considered and deferred; see the ADR.
- Next: domain models and endpoints, API integration in the web app, automated tests.
