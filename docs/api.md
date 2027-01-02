# API HTTP: rutas, sesiones y errores

Describe lo que la API hace hoy. Las decisiones numeradas (D-xx) están en [el modelo de datos](modelo/README.md#4-decisiones-cerradas). El código está en [apps/api/src](../apps/api/src/).

## Rutas

| Método y ruta                     | Acceso                            | Descripción                              |
| --------------------------------- | --------------------------------- | ---------------------------------------- |
| `GET /health`                     | Público                           | `{"status":"ok"}`. No comprueba la base  |
| `POST /api/invitaciones/reclamar` | Público, con enlace de invitación | Vincula una cuenta de familia a un socio |
| `POST /api/auth/login`            | Público                           | Abre una sesión                          |
| `POST /api/auth/logout`           | Público                           | Cierra la sesión                         |
| `GET /api/auth/sesion`            | Con sesión                        | Devuelve el usuario de la sesión actual  |
| `GET /api/socios`                 | Sesión de admin o scouter         | Lista los asociados                      |
| `POST /api/socios`                | Sesión de admin                   | Da de alta a un asociado                 |
| `GET /api/socios/:id`             | Sesión de admin o scouter         | Devuelve la ficha de un asociado         |
| `PATCH /api/socios/:id`           | Sesión de admin o scouter         | Modifica los datos de la ficha           |
| `POST /api/socios/:id/baja`       | Sesión de admin                   | Da de baja a un asociado                 |
| `POST /api/socios/:id/seccion`    | Sesión de admin                   | Cambia de sección a un asociado          |
| `POST /api/socios/:id/activar`    | Sesión de admin                   | Pasa a un asociado de prueba a activo    |
| `GET /api/socios/:id/salud`       | Sesión de admin o scouter         | Devuelve los datos de salud              |
| `PUT /api/socios/:id/salud`       | Sesión de admin                   | Guarda los datos de salud                |
| `POST /api/socios/:id/acceso`     | Sesión de admin                   | Crea la cuenta de un scouter             |
| `POST /api/socios/:id/invitaciones` | Sesión de admin | Invita a la familia de un educando |
| `GET /api/secciones`              | Sesión de admin o scouter         | Lista las secciones activas, en su orden |
| `PATCH /api/secciones/:id`        | Sesión de admin                   | Edita una sección                        |
| `DELETE /api/secciones/:id`       | Sesión de admin                   | Borra una sección sin historial          |

No hay todavía rutas para crear secciones ni actividades. Las cuentas de familia se crean al reclamar una invitación.

## Generalidades

- Los cuerpos se envían y se devuelven en JSON. Todos los errores tienen la forma `{"code":"...","message":"..."}`. El cliente debe decidir por `code`, no por el texto ni solo por el estado HTTP.
- Mientras la API comprueba los índices de la base al arrancar, todo `/api` responde `503` con `SERVICIO_NO_DISPONIBLE`. `/health` responde desde el principio. Ver [la guía de MongoDB](operacion/mongodb.md#índices).
- Errores comunes a cualquier ruta. Ninguno incluye trazas ni detalles internos:

| Situación                                               | Código                |        HTTP | Mensaje                     |
| ------------------------------------------------------- | --------------------- | ----------: | --------------------------- |
| La ruta no existe, o no admite ese método               | `RUTA_NO_ENCONTRADA`  |         404 | La ruta no existe           |
| Cuerpo o URL que no se puede leer (p. ej. JSON erróneo) | `DATOS_INVALIDOS`     |         400 | Datos de entrada no válidos |
| Cuerpo de más de 100 kB                                 | `DATOS_INVALIDOS`     |         400 | Datos de entrada no válidos |
| Fallo inesperado                                        | `ERROR_INTERNO`       |         500 | Error interno               |

## Iniciar sesión: `POST /api/auth/login`

**Entrada:** `email` (formato válido) y `password` (8 a 128 caracteres). Se validan antes de tocar la base de datos. El correo se normaliza a minúsculas y sin espacios.

**Éxito (`200`):** `{"usuario":{"_id":"...","email":"...","rol":"..."}}` y la cookie de sesión. El token no va en el cuerpo, y `passwordHash` no se devuelve nunca.

| Situación                                     | Código                    | HTTP | Mensaje                                                |
| --------------------------------------------- | ------------------------- | ---: | ------------------------------------------------------ |
| Entrada no válida                             | `DATOS_INVALIDOS`         |  400 | Datos de entrada no válidos                            |
| Credenciales incorrectas o cuenta inexistente | `CREDENCIALES_NO_VALIDAS` |  401 | Correo o contraseña incorrectos                        |
| Contraseña correcta, cuenta desactivada       | `CUENTA_DESACTIVADA`      |  403 | Tu cuenta está desactivada; contacta con la asociación |
| Fallo inesperado                              | `ERROR_INTERNO`           |  500 | Error interno                                          |

**Orden de comprobación:** 1) validar la entrada; 2) buscar la cuenta; 3) verificar la contraseña con Argon2, también si la cuenta no existe; 4) solo si es correcta, comprobar `activo`. Así no se revela el estado de una cuenta a quien no acierta la contraseña (D-30).

**Limitaciones conocidas:**

- El login **no tiene límite de intentos**.
- El tiempo de respuesta difiere ligeramente según exista la cuenta, aunque ambos casos ejecutan Argon2. Aceptado.

## Sesiones (D-29, D-31)

Al iniciar sesión se genera un token aleatorio de 256 bits. La cookie `sid` lo contiene en claro; la base guarda solo su hash SHA-256.

| Atributo de la cookie | Valor                          |
| --------------------- | ------------------------------ |
| `HttpOnly`            | Sí                             |
| `SameSite`            | `Strict`                       |
| `Path`                | `/`                            |
| Caducidad             | 24 horas, sin renovación       |
| `Secure`              | Solo con `NODE_ENV=production` |

En desarrollo se emite sin `Secure` porque muchos navegadores no guardarían la cookie en `http://localhost`. Para evitar que un servidor la emita así por error, la API no arranca si `PUBLIC_URL` es `https://` y `NODE_ENV` no es `production`. Las sesiones no se firman, por lo que no hay ningún secreto de firma que configurar.

El documento de la colección `sesiones` tiene `usuarioId`, `tokenHash`, `expiraEn`, `revocadaEn`, `ultimoUso`, `ip` (máximo 45 caracteres), `userAgent` (máximo 255) y `createdAt`.

- La sesión se guarda **antes** de enviar la cookie. Si la escritura falla, el login devuelve `500` sin cookie.
- Si la sesión se guarda pero la respuesta no llega al cliente, queda una sesión huérfana hasta que caduca. Sin el token no se puede usar.
- `ultimoUso` se escribe al crear la sesión y no se actualiza; se hará cuando haya un caso que lo necesite.
- Las sesiones caducadas dejan de valer, pero **no se borran** de la base.
- **Pendiente de privacidad:** actualizar la política para indicar que se guardan IP y _user agent_, y definir su plazo de conservación.

## Cerrar sesión: `POST /api/auth/logout`

Responde siempre `200` sin cuerpo y borra la cookie, haya o no sesión. Si la cookie corresponde a una sesión vigente, la marca como revocada (`revocadaEn`).

**Si falla la base de datos:** responde `200`, borra la cookie y registra el error, pero la sesión sigue vigente en el servidor hasta que caduque. Quien conserve el token podría seguir usándolo hasta entonces. Se acepta en el MVP; se revisará si algún caso exige revocación inmediata.

## Rutas protegidas

### `requiereSesion` (D-32)

En cada petición calcula el SHA-256 del token, busca una sesión que no esté revocada ni caducada y después consulta el usuario, que debe existir y estar activo. Son dos consultas por petición. Por eso, desactivar una cuenta o cambiar su rol tiene efecto en la petición siguiente.

Si falla cualquiera de las comprobaciones, la respuesta es la misma: `401` con `{"code":"SESION_NO_VALIDA","message":"Sesión no válida"}`.

A la petición solo se le añaden `_id`, `rol` y `sesionId`.

### `requiereRol`

Se monta después de `requiereSesion` y compara el rol global (`admin`, `responsable`, `familia` o `socio`) con los permitidos. Si no coincide, o si la lista está vacía, responde `403` con `ROL_NO_AUTORIZADO`.

No comprueba a qué sección pertenece un responsable: eso corresponde al servicio de cada recurso (D-33), como hace `comprobarPermisoFicha` con las fichas.

## Reclamar una invitación: `POST /api/invitaciones/reclamar`

**Entrada:**

```json
{
  "token": "token recibido en el enlace",
  "email": "familia@ejemplo.org",
  "password": "de 8 a 128 caracteres",
  "datosTutor": { "nombre": "obligatorio", "apellidos": "opcional", "telefono": "opcional" }
}
```

Si el correo ya tiene cuenta, `password` debe ser la suya, y la cuenta debe estar activa y tener rol `familia`. Si no la tiene, se crea con ese rol.

**Éxito (`200`):** `{"usuario":{"_id":"...","email":"..."},"tutorId":"...","yaVinculado":false,"anadidoAhora":true}`. La invitación queda usada aunque el tutor ya estuviera vinculado (`yaVinculado: true`).

**Errores:** ver [la tabla de códigos](modelo/README.md#4-decisiones-cerradas), con qué puede reintentar el cliente.

**Protecciones:** cinco fallos cancelan la invitación, sean contraseñas incorrectas (D-26) o correos distintos del de destino (D-38). Además, se admiten 20 peticiones cada 15 minutos por IP y 10 por correo (D-27), contadas en memoria y por proceso.

**Correo de destino (D-38):** si la invitación tiene `emailDestino`, `email` debe coincidir con él, sin distinguir mayúsculas. Si no, la respuesta es `INVITACION_NO_VALIDA`, la misma que para un enlace caducado. Una invitación sin `emailDestino` admite cualquier correo.

## Asociados

Las rutas que modifican exigen una sesión de administrador. Las de lectura admiten también a los scouters (rol `responsable`), con estos límites:

- El listado no les incluye las bajas.
- Solo ven su propia ficha y las de los educandos de la sección que tienen asignada en ese momento. Las demás responden `403` con `SIN_PERMISO`.
- Ven la salud de cualquier asociado, sin modificarla (D-43).

- **`GET /api/socios`** responde `200` con `{"socios":[...]}`: `_id`, `nombre`, `apellidos`, `funcion`, `estado` y `seccion` (el nombre de la sección actual, o `null`). Al administrador le incluye las bajas, que la web oculta por defecto.
- **`POST /api/socios`** exige `nombre`, `apellidos`, `funcion`, `fechaAlta` (`AAAA-MM-DD`) y `seccionId`, y no admite ningún otro campo. Responde `201` con la ficha, en estado `prueba`. Crea a la persona y abre su asignación a la sección en la misma transacción: si algo falla, no se guarda nada.
- **`GET /api/socios/:id`** responde `200` con `{"socio":{...}}`: `_id`, `nombre`, `apellidos`, `funcion`, `estado`, `fechaAlta` e `historial`: una lista de `{seccion, fechaInicio, fechaFin}`, de la más reciente a la más antigua, con `fechaFin: null` en la sección actual. Incluye también los datos personales y de contacto que se modifican con `PATCH`; los que no se hayan rellenado nunca pueden faltar.
- **`PATCH /api/socios/:id`** admite `nombre` (1 a 80 caracteres), `apellidos` (1 a 120) y `funcion` (`educando` o `scouter`); `fechaNacimiento` (`AAAA-MM-DD`), `numeroAsde`, `dni`, `email`, `direccion`, `codigoPostal`, `municipio`, `tallaCamiseta` y `observaciones`, que se vacían con `""`; `telefonos` (lista de hasta cinco) y `bonoTransporte` (`true`, `false` o `null` si no se ha preguntado). Todos son opcionales. El formato del DNI no se comprueba. Responde `200` con la ficha actualizada, como la ruta anterior. Cualquier otro campo se rechaza, también `estado`: dar de baja es una operación aparte, porque además cierra la sección. Un scouter solo modifica su propia ficha y no puede cambiar su función; repetir la que ya tiene se admite. En los demás casos responde `403` con `SIN_PERMISO`.
- **`POST /api/socios/:id/baja`** exige `fechaBaja` (`AAAA-MM-DD`). En una misma transacción pone el estado `baja` y cierra con esa fecha la asignación a la sección. Responde `200` con la ficha. Si tiene cuenta, la desactiva y deja de poder entrar. No borra a la persona ni su historial. El borrado al mes (D-20) no está programado.
- **`POST /api/socios/:id/seccion`** exige `seccionId` y `fecha` (`AAAA-MM-DD`). En una misma transacción cierra la asignación actual y abre la nueva con esa fecha. Responde `200` con la ficha. Si hay dos cambios simultáneos, solo queda una sección abierta.
- **`POST /api/socios/:id/activar`** no lleva cuerpo. Pasa de `prueba` a `activo` y responde `200` con la ficha. No cambia la sección (D-13). Desde cualquier otro estado responde `409`.
- **`GET /api/socios/:id/salud`** responde `200` con `{"salud":{...}}`: `alergiasAlimentarias`, `otrasAlergias`, `informacionMedica`, `medicacion` y `updatedAt`, o `{"salud":null}` si nunca se ha rellenado. Estos datos no aparecen en ninguna otra ruta (D-43).
- **`PUT /api/socios/:id/salud`** exige los cuatro textos, de hasta 1000 caracteres; `""` los deja vacíos. Sustituye los anteriores, apunta qué usuario los cambió y responde como el `GET`.
- **`POST /api/socios/:id/acceso`** exige `email`. Crea una cuenta con rol `responsable`, la vincula a la ficha y responde `201` con `{"acceso":{"email":"...","password":"..."}}`. La contraseña la genera el servidor y solo se devuelve esta vez: en la base queda su hash. Si la ficha no es de un scouter, está de baja o ya tiene cuenta, no se crea nada.
- **`POST /api/socios/:id/invitaciones`** exige `email`, el único correo que podrá usarla (D-38). Responde `201` con `{"invitacion":{"email":"...","token":"...","expiraEn":"..."}}`. Caduca a los siete días (D-49). El token solo se devuelve esta vez: en la base queda su SHA-256. Cada tutor necesita su propia invitación.

| Situación                                 | Código                | HTTP | Mensaje                      |
| ----------------------------------------- | --------------------- | ---: | ---------------------------- |
| Datos no válidos o campos no permitidos   | `DATOS_INVALIDOS`     |  400 | Revisa los datos del asociado |
| Identificador no válido o que no existe   | `SOCIO_NO_ENCONTRADO` |  404 | No se encontró al asociado   |
| La baja es anterior a la entrada en la sección | `FECHA_NO_VALIDA` |  400 | La baja no puede ser anterior a la entrada en la sección |
| La sección elegida es la actual, o la fecha es anterior a la de entrada | `CAMBIO_NO_VALIDO` |  400 | Elige otra sección y una fecha no anterior a la de entrada |
| Baja o cambio de sección de quien ya está de baja | `SOCIO_NO_DISPONIBLE` |  409 | El asociado ya está de baja / El asociado está de baja |
| Dar acceso a quien no es scouter, está de baja o ya tiene cuenta | `SOCIO_NO_DISPONIBLE` |  409 | Solo se da acceso a scouters de alta y sin cuenta |
| Invitar a la familia de un scouter o de una baja | `SOCIO_NO_DISPONIBLE` |  409 | Solo se invita a familias de educandos de alta |
| El correo del acceso ya tiene cuenta      | `CORREO_DUPLICADO`    |  409 | Ya existe una cuenta con ese correo |
| Activar a quien no está en prueba         | `SOCIO_NO_DISPONIBLE` |  409 | El asociado no está en prueba |
| La sección no existe o está desactivada   | `SECCION_NO_ENCONTRADA` |  404 | No se encontró la sección  |

## Secciones

**`GET /api/secciones`** responde `200` con `{"secciones":[{"_id":"...","nombre":"..."}]}`: solo las activas, según su campo `orden`.

- [Contrato de `PATCH /api/secciones/:id`](modelo/README.md#contrato-patch-apiseccionesid)
- [Contrato de `DELETE /api/secciones/:id`](modelo/README.md#contrato-delete-apiseccionesid)

Las tres exigen además las respuestas de `requiereSesion` y `requiereRol` descritas arriba.
