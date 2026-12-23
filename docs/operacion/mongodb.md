# MongoDB local: persistencia y copias de seguridad

Para el MongoDB de desarrollo de `docker-compose.yml` (servicio `mongo`). No sirve para producción: allí harán falta copias programadas, cifradas y con un plazo de conservación, que se decidirán con el despliegue.

Los comandos se ejecutan desde la raíz del repositorio, con los contenedores arrancados (`docker compose up -d --wait`).

## Qué se conserva

Los datos de desarrollo están en el volumen `asociaciones_mongo-desarrollo`, fuera del contenedor.

| Acción | ¿Se conservan los datos de desarrollo? |
|---|---|
| `docker compose stop`, reiniciar el equipo | Sí |
| `docker compose down` y `up` | Sí |
| `docker compose down -v` | **No: borra el volumen** |
| Borrar el volumen o restablecer Docker Desktop | **No** |

El servidor de pruebas (`mongo-pruebas`) guarda todo en memoria: no se copia.

Un volumen **no es una copia de seguridad**: si se borra un dato por error, también desaparece de él.

## Antes de copiar

- **Para la API.** Si escribe mientras se copia, unas colecciones pueden reflejar un momento y otras otro.
- **Una copia es tan sensible como la base.** Contiene correos, hashes de contraseña y los datos de las personas. No la subas al repositorio ni la compartas. Las copias van a `copias-asociaciones`, en tu carpeta de usuario. Comprueba que esa carpeta no se sincronice con ningún servicio en la nube.

## 1. Hacer una copia

La copia se crea dentro del contenedor y después se saca. **No la redirijas con `>` en PowerShell:** transforma el contenido y la copia queda inservible.

En Windows (PowerShell):

```powershell
$carpeta = Join-Path $HOME "copias-asociaciones"
New-Item -ItemType Directory -Force $carpeta | Out-Null
$copia = Join-Path $carpeta ("desarrollo-{0:yyyyMMdd-HHmmss}.archive.gz" -f (Get-Date))
docker compose exec -T mongo mongodump --port 27018 --db asociaciones_desarrollo --archive=/tmp/copia.archive.gz --gzip
docker compose cp mongo:/tmp/copia.archive.gz "$copia"
docker compose exec -T mongo rm /tmp/copia.archive.gz
```

En Linux o macOS (bash o zsh). En Windows usa PowerShell: Git Bash convierte las rutas `/tmp` del contenedor en rutas de Windows y los comandos fallan.

```bash
carpeta="$HOME/copias-asociaciones"
mkdir -p "$carpeta"
copia="$carpeta/desarrollo-$(date +%Y%m%d-%H%M%S).archive.gz"
docker compose exec -T mongo mongodump --port 27018 --db asociaciones_desarrollo --archive=/tmp/copia.archive.gz --gzip
docker compose cp mongo:/tmp/copia.archive.gz "$copia"
docker compose exec -T mongo rm /tmp/copia.archive.gz
```

`mongodump` termina sin error aunque la base no exista o esté vacía. Por eso hay que comprobar la copia.

## 2. Comprobar la copia

Una copia que no se ha restaurado no está comprobada. Se restaura en **otra base**, `restauracion_desarrollo`, sin tocar la original. Los comandos valen en cualquier terminal donde siga definida la variable `copia`.

```sh
docker compose cp "$copia" mongo:/tmp/restaurar.archive.gz
docker compose exec -T mongo mongorestore --port 27018 --drop --archive=/tmp/restaurar.archive.gz --gzip "--nsFrom=asociaciones_desarrollo.*" "--nsTo=restauracion_desarrollo.*"
docker compose exec -T mongo rm /tmp/restaurar.archive.gz
```

La última línea de `mongorestore` debe decir `0 document(s) failed to restore`. Después compara las dos bases:

```sh
docker compose exec -T mongo mongosh --port 27018 --quiet --eval "for (const n of ['asociaciones_desarrollo', 'restauracion_desarrollo']) { const d = db.getSiblingDB(n); print(n); d.getCollectionNames().sort().forEach((c) => print('  ' + c + ': ' + d.getCollection(c).countDocuments() + ' documentos, ' + d.getCollection(c).getIndexes().length + ' indices')) }"
```

Las dos listas deben coincidir. Si la segunda está vacía, la copia no contiene nada. Para eliminar la base de comprobación:

```sh
docker compose exec -T mongo mongosh --port 27018 --quiet --eval "db.getSiblingDB('restauracion_desarrollo').dropDatabase()"
```

## 3. Recuperar la base

**Sustituye los datos actuales por los de la copia.** `--drop` borra antes cada colección incluida en la copia; lo escrito después de hacerla se pierde. Si la base actual tiene algo que quieras conservar, haz primero otra copia.

Para la API. En una terminal nueva, indica qué copia usar (`ls $HOME/copias-asociaciones` las muestra):

```powershell
$copia = Join-Path $HOME "copias-asociaciones/NOMBRE_DEL_ARCHIVO"
```

```bash
copia="$HOME/copias-asociaciones/NOMBRE_DEL_ARCHIVO"
```

Y restaura:

```sh
docker compose cp "$copia" mongo:/tmp/restaurar.archive.gz
docker compose exec -T mongo mongorestore --port 27018 --drop --archive=/tmp/restaurar.archive.gz --gzip
docker compose exec -T mongo rm /tmp/restaurar.archive.gz
```

Comprueba que la última línea de `mongorestore` diga `0 document(s) failed to restore`.

## Índices

Los índices únicos impiden guardar duplicados, por ejemplo dos cuentas con el mismo correo. La API los comprueba al arrancar y, mientras tanto, responde 503 en `/api`.

| Entorno | Si falta un índice | Si hay uno que no está en los modelos |
|---|---|---|
| Desarrollo y pruebas | Lo crea. Si no puede, la API se cierra y dice por qué | Avisa y lo conserva |
| Producción | No arranca y no cambia nada | Avisa y lo conserva |

**Ningún índice se borra automáticamente.** Un índice con los mismos campos y condiciones pero otro nombre se da por válido.

Desde `apps/api`, sobre la base de tu `.env`:

```sh
npm run db:indices                              # muestra las diferencias, no cambia nada
npm run db:indices -- --crear                   # crea los que faltan
npm run db:indices -- --borrar coleccion.nombre # borra uno
```

En un servidor, sin herramientas de desarrollo y con las variables ya definidas: `node dist/herramientas/indices.js` con las mismas opciones.

Si la API no puede crear un índice:

- **`DuplicateKey`:** hay datos repetidos. Corrígelos y vuelve a arrancar. Mientras tanto no existe esa protección.
- **Índice incompatible:** hay uno con el mismo nombre o los mismos campos y otras condiciones. Míralo, bórralo con `--borrar` y arranca de nuevo para que se cree el correcto. Entre ambos pasos no hay protección: hazlo con la API parada.

Un modelo nuevo debe añadirse a `MODELOS` en [models/index.ts](../../apps/api/src/models/index.ts); si no, no tendrá índices.
