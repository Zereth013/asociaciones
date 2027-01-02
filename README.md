# asociaciones

## Descripción del proyecto

Plataforma de gestión de asociaciones: socios, familias, secciones y actividades. El primer caso es un grupo scout local, y el modelo pretende poder adaptarse a otras asociaciones. Es un trabajo de curso y, a la vez, un proyecto personal con el que aprender ingeniería de software.

## Estado actual

**Desarrollo temprano. No está listo para un uso real.** La API cubre la autenticación, el reclamo de invitaciones y unas primeras operaciones con asociados y secciones. La aplicación web permite entrar, elegir una sección, ver el listado y la ficha de los asociados, darlos de alta y de baja, modificarlos, cambiarlos de sección y salir.

### Limitaciones conocidas

- **No cargar datos reales de socios.** El [modelo de datos](docs/modelo/README.md) pone como condición la verificación del correo, que todavía no existe.
- El login no tiene límite de intentos. Solo se limita el reclamo de invitaciones, en memoria y por proceso.
- Los administradores solo se crean desde la terminal, y las cuentas de scouter, desde su ficha. Las de familia se crean con la invitación de un administrador, que de momento les entrega el enlace a mano. Una familia puede entrar, pero todavía no ve a sus socios.
- Un scouter puede consultar el listado, la salud de todos y las fichas de los educandos de su sección, y modificar sus propios datos. Todavía no puede cambiar su contraseña.
- No hay despliegue preparado.

## Funcionalidad implementada

### API

| Ruta                              | Qué hace                                                               |
| --------------------------------- | ---------------------------------------------------------------------- |
| `GET /health`                     | Comprueba que la API responde                                          |
| `POST /api/invitaciones/reclamar` | Reclama una invitación y vincula una cuenta de familia a un socio      |
| `POST /api/auth/login`            | Abre una sesión en el servidor, identificada con una cookie `HttpOnly` |
| `POST /api/auth/logout`           | Revoca la sesión y borra la cookie                                     |
| `GET /api/auth/sesion`            | Devuelve el usuario de la sesión actual                                |
| `GET /api/socios`                 | Lista los asociados; las bajas, solo para el admin                    |
| `POST /api/socios`                | Da de alta a un asociado en una sección (solo admin)                   |
| `GET /api/socios/:id`             | Devuelve la ficha de un asociado, según permisos                          |
| `PATCH /api/socios/:id`           | Modifica una ficha; un scouter, solo la suya       |
| `POST /api/socios/:id/baja`       | Da de baja a un asociado y cierra su sección (solo admin)              |
| `POST /api/socios/:id/seccion`    | Cambia de sección a un asociado y conserva el historial (solo admin)   |
| `POST /api/socios/:id/activar`    | Pasa a un asociado de prueba a activo (solo admin)                     |
| `GET /api/socios/:id/salud`       | Devuelve los datos de salud (admin y scouters)      |
| `PUT /api/socios/:id/salud`       | Guarda los datos de salud (solo admin)                                 |
| `POST /api/socios/:id/acceso`     | Crea la cuenta de un scouter y la vincula a su ficha (solo admin)      |
| `POST /api/socios/:id/invitaciones` | Crea el enlace con el que una familia se une a un educando (solo admin) |
| `GET /api/secciones`              | Lista las secciones activas (admin y scouters)                  |
| `PATCH /api/secciones/:id`        | Edita una sección (solo admin)                                         |
| `DELETE /api/secciones/:id`       | Borra una sección sin historial (solo admin)                           |

- Las contraseñas se guardan con Argon2id. De los tokens de sesión y de invitación solo se guarda el SHA-256.
- `requiereSesion` comprueba la sesión y la cuenta en cada petición; `requiereRol` comprueba el rol global del usuario.
- Reclamar una invitación y borrar una sección se hacen en transacciones de MongoDB.
- Los índices se gestionan de forma explícita al arrancar: en desarrollo se crean los que faltan, en producción solo se comprueban y nunca se borran automáticamente. Mientras tanto `/api` responde `503`.

Las peticiones, respuestas y códigos de error están en [docs/api.md](docs/api.md).

### Modelos de datos

Hay modelos de Mongoose para usuarios, tutores, socios, secciones, asignaciones a sección, invitaciones, sesiones y actividades. La mayoría todavía no tiene rutas. La auditoría de secciones y las inscripciones están diseñadas, pero no tienen modelo.

### Web

Aplicación Angular con seis páginas, cargadas de forma diferida:

- `/acceso`: formulario para entrar con correo y contraseña. La raíz redirige a ella.
- `/invitacion`: con el enlace que recibe, una familia crea su cuenta, o usa la que ya tiene, y queda vinculada al educando.
- `/inicio`: muestra quién ha entrado y un enlace por cada sección activa, que abre el listado ya filtrado. Permite salir. Sin sesión, redirige a `/acceso`.
- `/asociados`: tabla con el nombre, la función, la sección y el estado de cada asociado, un buscador por nombre, un filtro por sección y una casilla para mostrar las bajas, ocultas por defecto. Sin sesión, redirige a `/acceso`; las bajas solo las ve el administrador.
- `/asociados/nuevo`: formulario de alta, con la sección obligatoria. Al terminar, abre la ficha nueva.
- `/asociados/:id`: ficha de una persona, con formularios para modificar sus datos personales, de contacto y de salud, con los mismos permisos. Si es scouter, permite crearle una cuenta; la contraseña se muestra una sola vez. Si es educando, permite invitar a su familia con un enlace. También muestra su historial de secciones y permite cambiarla de sección o darla de baja, indicando la fecha.

## Tecnologías

| Ámbito        | Tecnología                                                            |
| ------------- | --------------------------------------------------------------------- |
| Lenguaje      | TypeScript 6.0                                                        |
| Web           | Angular 22                                                            |
| API           | Node.js 24, Express 5, Zod 4, Argon2                                  |
| Base de datos | MongoDB 9.0.9 (replica set de un nodo), Mongoose 9                    |
| Pruebas       | Ejecutor de pruebas de Node.js (API), Vitest 5 (web)                  |
| Herramientas  | npm workspaces, Docker Compose, ESLint 10, Prettier 3, GitHub Actions |

## Estructura del proyecto

```text
.
├── apps/
│   ├── api/
│   │   ├── scripts/        # pruebas de la API (prueba-*.ts) y datos de ejemplo
│   │   └── src/
│   │       ├── compartido/ # código común: configuración, base de datos y errores
│   │       ├── config/     # cookie de sesión
│   │       ├── herramientas/ # comandos: crear administrador e índices
│   │       ├── middleware/ # comprobación de sesión y rol
│   │       ├── models/     # modelos de Mongoose
│   │       ├── modulos/    # código nuevo, por módulos: socios, secciones y usuarios
│   │       ├── servicios/  # operaciones anteriores a los módulos
│   │       ├── app.ts      # rutas
│   │       └── server.ts   # arranque
│   └── web/                # aplicación Angular
├── docs/
│   ├── adr/                # decisiones de arquitectura
│   ├── modelo/             # modelo de datos y decisiones numeradas
│   ├── operacion/          # MongoDB: persistencia, copias, índices
│   ├── api.md              # referencia de la API HTTP
│   └── asociados.md        # comportamiento y permisos del módulo de asociados
├── .github/workflows/      # integración continua
└── docker-compose.yml      # MongoDB para desarrollo y pruebas
```

## Puesta en marcha

### Requisitos

- Node.js 24 (24.15 o posterior) y npm 11
- Docker con Docker Compose
- Git

No basta con un MongoDB independiente, porque algunas operaciones usan transacciones. Docker Compose proporciona un replica set.

### Arrancar en local

Desde una terminal (bash, zsh o PowerShell):

```bash
git clone https://github.com/Zereth013/asociaciones.git
cd asociaciones
npm ci
cp apps/api/.env.example apps/api/.env
docker compose up -d --wait
npm run dev --workspace apps/api
```

En una segunda terminal, desde la raíz del repositorio:

```bash
npm start --workspace apps/web
```

La API escucha en `http://localhost:3000` y escribe `API preparada` cuando está lista. La web está en `http://localhost:4200`, y su servidor de desarrollo reenvía `/api` a la API. Para comprobar ambas, abre `http://localhost:4200/api/health`: debe devolver `{"status":"ok"}`.

En una instalación nueva no existe ninguna cuenta. Para crear un administrador:

```bash
npm run crear-admin --workspace apps/api -- correo@ejemplo.com
```

La contraseña se genera al azar y se muestra una sola vez. Si el correo ya tiene cuenta, el comando falla y no la modifica.

Para llenar la base de desarrollo con secciones y asociados inventados:

```bash
npm run datos-ejemplo --workspace apps/api
```

No borra nada: si ya hay secciones o asociados, se niega.

### Configuración

La API lee variables de entorno. En desarrollo salen de `apps/api/.env`, que no se sube a git.

| Variable      | Obligatoria | Descripción                                                  |
| ------------- | ----------- | ------------------------------------------------------------ |
| `NODE_ENV`    | Sí          | `development`, `test` o `production`                         |
| `MONGODB_URI` | Sí          | El nombre de la base debe corresponder con `NODE_ENV`        |
| `PORT`        | No          | `3000` si se omite                                           |
| `PUBLIC_URL`  | No          | Dirección pública de la web. Si es `https`, usa `production` |

El nombre de la base termina en `_desarrollo` en desarrollo y en `_pruebas` o `_pruebas_rs` en las pruebas; el de producción no usa ninguno de esos sufijos. Si no se cumple, la API no arranca. Ver [el ADR 0002](docs/adr/0002-entornos-y-portabilidad.md).

### Base de datos

Los datos de desarrollo se guardan en un volumen de Docker. `docker compose down -v` lo borra. Las copias de seguridad, la restauración y la gestión de índices están en [docs/operacion/mongodb.md](docs/operacion/mongodb.md).

### Compilación para producción

`npm run build --workspaces` compila las dos aplicaciones, y `npm start --workspace apps/api` ejecuta la API compilada con las variables ya definidas en el entorno. En producción la API no crea índices: ejecuta antes `node dist/herramientas/indices.js --crear` desde `apps/api`. El alojamiento y el despliegue están sin definir.

## Pruebas

```bash
docker compose up -d --wait mongo-pruebas
npm test
```

`npm test` ejecuta las pruebas de la API y después las de la web.

- **API:** pruebas de integración contra un MongoDB real, un archivo cada vez. Cubren la configuración, login y logout, la comprobación de sesión y rol, el reclamo de invitaciones (también simultáneo y con una transacción reintentada), el listado, la edición y el borrado de secciones, el listado, la ficha, el alta, la modificación, la baja y el cambio de sección de asociados, la creación de administradores, y los índices al arrancar.
- **Web:** pruebas unitarias del componente raíz, del error de credenciales, de la protección de la página de inicio, de sus enlaces a las secciones, y del listado, el alta y la ficha de los asociados. No necesitan base de datos.

**Las pruebas de la API borran todos los datos de la base que usan.** Leen `apps/api/.env.pruebas`, que apunta a `mongo-pruebas` (puerto `27019`, datos en memoria), y se niegan a usar una base cuyo nombre no termine en `_pruebas` o `_pruebas_rs`. Las variables ya definidas en tu terminal tienen prioridad sobre ese archivo.

Para ejecutar una sola prueba de la API, desde `apps/api`:

```bash
node --env-file=.env.pruebas --import tsx scripts/prueba-logout.ts
```

## Calidad del código

```bash
npm run lint                             # ESLint, para todo el repositorio
npm run typecheck --workspace apps/api   # API y sus pruebas
npm run format                           # reescribe los archivos con Prettier
npm run format:check                     # comprueba el formato sin escribir
```

El ejecutor de pruebas no comprueba los tipos: lo hace `typecheck`, y en la web la compilación. La configuración común está en `eslint.config.mjs`, `.prettierrc.json` y `.editorconfig`. `.gitattributes` mantiene saltos de línea LF en cualquier sistema, también en Windows.

## Integración continua

En cada subida y en cada _pull request_, [GitHub Actions](.github/workflows/ci.yml) instala desde el lockfile en una máquina Linux limpia, comprueba formato, linter y tipos de la API, compila las dos aplicaciones y ejecuta `npm test` contra `mongo-pruebas`. No necesita secretos y no despliega nada.

## Decisiones de arquitectura

- [ADR 0001: monolito modular en vez de microservicios](docs/adr/0001-monolito-modular.md). Las fronteras entre módulos se aplican de forma gradual: las rutas actuales siguen en `app.ts`.
- [ADR 0002: entornos separados y configuración fuera del código](docs/adr/0002-entornos-y-portabilidad.md).
- [ADR 0003: estructura modular de la API](docs/adr/0003-estructura-de-modulos.md). El código nuevo nace en su módulo; el anterior se mueve cuando haya que modificarlo a fondo.
- [Modelo de datos y decisiones numeradas](docs/modelo/README.md) (D-01 a D-47). Describe el diseño, que va más allá de lo implementado.
- [Módulo de asociados](docs/asociados.md): comportamiento y permisos acordados, y qué hay implementado.
- [Referencia de la API](docs/api.md), con las sesiones y los códigos de error.

## Hoja de ruta

Trabajo previsto, en orden. Nada de esto está implementado salvo lo indicado arriba, y no hay fechas.

1. Crear el primer administrador y entrar en la aplicación desde la web. **Hecho.**
2. Socios y secciones. **En curso:** hechos el listado, la ficha básica, las altas, las bajas, las modificaciones y los cambios de sección. Faltan el resto de la ficha, el acceso de los scouters y la pantalla de secciones.
3. Invitar a las familias.
4. Actividades y calendario.
5. Inscripciones y asistencia.
6. Pedidos: catálogo, estado y exportación.
7. Avisos y documentos.
8. Panel de administración, con resumen y estadísticas.
9. Documentación de la API con OpenAPI (Swagger), límite de intentos en el login y despliegue con datos inventados.

Quedan para más adelante las cuotas, las rondas y lo necesario para cargar datos reales: verificación del correo y revisión de privacidad.
