# Modelo de datos: Plataforma de gestión de asociaciones

**Estado:** borrador de diseño, cerrado a 16/12/2026 y actualizado a 25/12/2026
**Ámbito:** MVP con el caso inicial del Grupo Scout 291 "Alfa Centauro", diseñado para poder adaptarse a otras asociaciones (clubes deportivos, por ejemplo).

Este documento describe el diseño, no el código. El esquema de Mongoose se escribe a partir de aquí. De los cambios del módulo de asociados (D-39 a D-47), en el código están el campo `funcion` (D-42) y las reglas del alta, la baja y el cambio de sección (D-39, D-40), sin la auditoría; falta el resto. Su comportamiento y sus permisos se detallan en [Módulo de asociados](../asociados.md).

---

## 1. Principios

- **Una sola fuente de verdad por dato.** Nada se duplica si puede calcularse con una consulta (por ejemplo, las faltas de un socio se cuentan sobre `inscripciones`, no se guardan en `socios`).
- **Identidad separada del perfil.** El correo y las credenciales viven solo en `usuarios`. Los perfiles (`tutores`, `socios`) referencian al usuario por `_id`.
- **Historial por periodos.** La pertenencia a una sección es un periodo con inicio y fin. No existe un campo "sección actual".
- **Auditoría inmutable.** Los eventos de `auditoria_seccion` solo se insertan. Un error se corrige con un evento nuevo, nunca editando el antiguo.
- **Datos mínimos.** Solo se guarda lo necesario para gestionar la asociación. Los datos de salud y los bancarios van en colecciones aparte, con permisos propios.

---

## 2. Roles y permisos

| Rol | Puede | No puede |
|---|---|---|
| **Admin** | Crear usuarios e invitaciones, asignar roles, gestionar secciones, mover socios (individual o en lote), crear y modificar actividades de cualquier sección, revocar el acceso de un tutor. | — |
| **Responsable** (scouter) | Ver todas las secciones. Ver la ficha de los educandos de su sección y la salud de todos los socios. Ver y modificar su propia ficha. Crear y modificar actividades de sus secciones asignadas. Gestionar pedidos. | Crear o modificar usuarios, dar roles, mover socios. Modificar fichas de educandos o datos de salud. Ver fichas de otras secciones (salvo la salud) o datos bancarios. |
| **Familia (tutor)** | Ver calendario y actividades, inscribir a sus socios, hacer pedidos, consultar información del grupo y la ficha de sus socios. | Ver datos que no sean de sus socios. Modificar la ficha: pide los cambios al admin. |
| **Socio mayor de edad** | Mismos permisos que familia, sobre sus propios datos. Los tutores siguen viendo la cuota y los pagos. | Ver datos de otros socios. |

**Regla de cuentas:** un usuario tiene un solo rol. Un tutor que también es responsable tiene dos cuentas separadas.

**Cuentas de prueba:** un socio en prueba puede inscribirse a actividades, ver calendario e información de su sección, y acumular faltas. No puede hacer pedidos. No paga cuota.

---

## 3. Colecciones

### 3.1 `usuarios`

Identidad y credenciales. Único lugar donde vive el correo de la cuenta.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `email` | string | Único. Normalizado a minúsculas y sin espacios en el servicio, y con `lowercase` y `trim` en el esquema como red de seguridad. |
| `passwordHash` | string | Hash con **Argon2id**. Nunca texto plano. |
| `rol` | enum | `admin`, `responsable`, `familia`, `socio`. Un solo valor. |
| `activo` | boolean | Permite desactivar una cuenta sin borrarla. |
| `emailVerificadoEn` | date \| null | Pendiente de implementar. Hasta entonces queda `null` y el admin lo ve en la ficha; es deuda condicionada (ver sección 6). |
| `ultimoAcceso` | date \| null | |
| `createdAt`, `updatedAt` | date | |

**Índice:** único sobre `email`. **Pendiente de implementar:** al añadir la anonimización se convertirá en índice parcial, excluyendo las cuentas anonimizadas, para que varias anonimizaciones no choquen por el correo.

### 3.2 `tutores`

Perfil de un adulto responsable de uno o más socios.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `usuarioId` | ObjectId → usuarios \| null | `null` mientras no tenga cuenta (D-41). |
| `nombre`, `apellidos`, `telefono` | string | |
| `email` | string \| null | Correo de contacto. No sirve para entrar: el de la cuenta está en `usuarios`. |
| `dni` | string \| null | Necesario si es titular de una cuenta bancaria. |
| `direccion` | objeto | **Por revisar.** |
| `createdAt`, `updatedAt` | date | |

**Índice:** único sobre `usuarioId`, solo cuando tiene valor. El actual no admite varios tutores sin cuenta.

La relación tutor-socio **no** se guarda aquí. Vive en `socios.tutores`.

Tampoco hay `activo` en el perfil: la revocación se gestiona solo con `usuarios.activo`, para no tener dos banderas que puedan contradecirse.

### 3.3 `socios`

Miembros de la asociación, sean menores o mayores de edad.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `usuarioId` | ObjectId → usuarios \| null | Solo si tiene cuenta propia (mayores de edad). `null` en menores. |
| `funcion` | enum | `educando`, `scouter`. |
| `tutores` | ObjectId[] → tutores | **Fuente de verdad** de la relación tutor-socio. Máximo dos, validado en el servicio. |
| `cuentaBancariaId` | ObjectId → cuentas_bancarias \| null | Los hermanos pueden apuntar a la misma. |
| `nombre` | string | |
| `apellidos` | string | Obligatorio (D-40). **Pendiente de la junta:** su política de privacidad dice que no se guardan en el área privada. |
| `fechaNacimiento` | date \| null | **Pendiente de la junta:** su política dice que no se guarda. Necesaria para avisar de cambios de edad. |
| `numeroAsde` | string \| null | Número en la federación. |
| `dni` | string \| null | **Pendiente de la junta.** |
| `email` | string \| null | Correo de contacto, no el de la cuenta. |
| `telefonos` | string[] | |
| `direccion`, `codigoPostal`, `municipio` | string \| null | Campos sueltos, para poder modificar uno sin enviar los demás. |
| `tallaCamiseta` | string \| null | |
| `bonoTransporte` | boolean \| null | Si tiene bono o no. `null` si aún no se ha preguntado. No se guarda el tipo ni el número. |
| `observaciones` | string \| null | Texto libre. No debe contener datos de salud. |
| `estado` | enum | `prueba`, `activo`, `baja`. |
| `fechaAlta` | date | Obligatoria. |
| `fechaFinPrueba` | date \| null | |
| `createdAt`, `updatedAt` | date | |

**Fuera del modelo, a propósito:** `seccionActualId` (la sección vive en `asignaciones_seccion`), `fechaBaja` (la baja vive en `auditoria_seccion`), `datosAdicionales` (puerta de entrada de datos de salud), la fecha de incorporación a la sección (es `fechaInicio` de la asignación abierta), y los datos de salud y bancarios (ver 3.11 y 3.12).

### 3.4 `secciones`

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `nombre` | string | Por ejemplo: Manada, Sección Scout. |
| `descripcion` | string | |
| `responsableIds` | ObjectId[] → usuarios | Responsables de la sección. Por retirar: los permisos salen de la ficha del scouter (D-47). |
| `activa` | boolean | |
| `orden` | number | Para mostrarlas en orden. |
| `createdAt`, `updatedAt` | date | |

### 3.5 `asignaciones_seccion`

Periodo en el que un socio pertenece a una sección. La estructura admite varias asignaciones abiertas a la vez, en secciones distintas, pero en este grupo el servicio permite solo una (D-39). El índice no impide dos abiertas en secciones distintas, así que el servicio debe evitarlo también con peticiones simultáneas.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `socioId` | ObjectId → socios | |
| `seccionId` | ObjectId → secciones | |
| `fechaInicio` | date | |
| `fechaFin` | date \| null | `null` significa que la asignación sigue abierta. |

**Validación:** `fechaFin >= fechaInicio` (en el servicio).

**Índice único parcial:** sobre `{socioId, seccionId}` con `partialFilterExpression: { fechaFin: null }`. **Verificado** en MongoDB 9.0.2: `getIndexes()` devuelve `unique: true` y ese filtro; cubre tanto `fechaFin: null` como el campo ausente. Los cuatro casos de inserción confirmaron que solo falla el duplicado de socio+sección abiertos.

### 3.6 `auditoria_seccion`

Registro inmutable de cada movimiento de un socio: alta, traslado o baja. Un movimiento genera **un** evento.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `socioId` | ObjectId → socios | |
| `tipo` | enum | `alta`, `traslado`, `baja`. |
| `seccionOrigenId` | ObjectId → secciones \| null | |
| `seccionDestinoId` | ObjectId → secciones \| null | |
| `asignacionCerradaId` | ObjectId → asignaciones_seccion \| null | |
| `asignacionAbiertaId` | ObjectId → asignaciones_seccion \| null | |
| `motivo` | enum \| null | Solo en `alta` y `traslado`. Ver tabla de validación. |
| `creadoPor` | ObjectId → usuarios | Quién ejecutó el movimiento. |
| `fechaEvento` | date | Cuándo ocurrió el hecho. Puede no coincidir con cuándo se registró. |

**Valores de `motivo`:**
- Para `alta`: `inscripcion_nueva`.
- Para `traslado`: `cambio_edad`, `peticion_familia`, `decision_admin`, `correccion_error`.

#### Tabla de validación de `auditoria_seccion`

| Tipo | `seccionOrigenId` | `seccionDestinoId` | `asignacionCerradaId` | `asignacionAbiertaId` | `motivo` |
|---|---|---|---|---|---|
| `alta` | `null` | obligatorio | `null` | obligatorio | `inscripcion_nueva` |
| `traslado` | obligatorio | obligatorio | obligatorio | obligatorio | uno de los 4 de traslado |
| `baja` | obligatorio | `null` | obligatorio | `null` | `null` |

**Dónde se valida:** los campos de un solo valor (enums, tipos, fechas) en el esquema de Mongoose. Las reglas que cruzan campos según el `tipo` se validan en el servicio, para poder devolver un mensaje claro.

### 3.7 `inscripciones`

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `actividadId` | ObjectId → actividades | |
| `socioId` | ObjectId → socios | |
| `inscritoPorId` | ObjectId → usuarios | Puede ser tutor, socio mayor o admin. |
| `estado` | enum | `pendiente`, `confirmada`, `cancelada`, `lista_espera`. |
| `asistencia` | enum | `pendiente`, `asistio`, `falta`. Las faltas se cuentan con una consulta, no con un contador. |
| `fechaInscripcion` | date | |
| `fechaConfirmacion` | date \| null | Necesaria para decidir el cobro de cancelaciones. |
| `fechaCancelacion` | date \| null | |
| `createdAt`, `updatedAt` | date | |

**Índice único parcial:** sobre `{actividadId, socioId}`, filtrando por `estado` distinto de `cancelada`. **A comprobar** igual que el de asignaciones.

### 3.8 `actividades`

**Borrador heredado, pendiente de revisar.** Campos previstos: título, descripción, fecha de inicio y fin, lista de secciones (puede ser una o varias), creador, estado (`borrador`, `publicada`, `cerrada`, `cancelada`), capacidad máxima.

Pendiente: relación con la ronda (ver 3.10).

### 3.9 `invitaciones`

**Diseñado.** El admin genera un enlace de un solo uso y caducidad corta, ligado a una ficha de socio. Cada tutor necesita su propia invitación. El token viaja en el fragmento del enlace y solo se guarda su SHA-256.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `socioId` | ObjectId → socios | La invitación decide el socio; el cliente nunca lo elige. |
| `tokenHash` | string | SHA-256 del token de 256 bits. Único. |
| `emailDestino` | string \| null | |
| `estado` | enum | `pendiente`, `usada`, `expirada`, `cancelada`. |
| `creadoPor` | ObjectId → usuarios | Admin que generó la invitación. |
| `expiraEn` | date | |
| `intentosFallidos` | number | Contador de contraseñas incorrectas. Al llegar a 5, `estado` pasa a `cancelada` y hay que regenerar la invitación. |
| `usadaEn` | date \| null | |
| `usuarioVinculadoId` | ObjectId → usuarios \| null | La cuenta que reclamó; en el segundo hijo la cuenta ya existía. |
| `createdAt`, `updatedAt` | date | |

**Índice:** único sobre `tokenHash`.

### 3.10 `rondas`

**Pendiente de diseñar.** Periodo de referencia configurable (un curso scout, una temporada deportiva). Afecta a cuotas e inscripciones, no a la pertenencia a una sección.

### 3.11 `datos_salud`

Un documento por socio, separado de la ficha para que una consulta normal de `socios` no los devuelva.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `socioId` | ObjectId → socios | Único. |
| `alergiasAlimentarias` | string | |
| `otrasAlergias` | string | |
| `informacionMedica` | string | Solo lo relevante para atender al socio. |
| `medicacion` | string | La necesaria durante las actividades. |
| `actualizadoPor` | ObjectId → usuarios | |
| `createdAt`, `updatedAt` | date | `updatedAt` se muestra en la ficha, para saber si la información es reciente. |

### 3.12 `cuentas_bancarias`

**Propuesta, por revisar.** Pertenece al titular. Los socios apuntan a ella con `cuentaBancariaId`.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `titularTutorId` | ObjectId → tutores \| null | El caso normal. Su nombre y su DNI se leen de su ficha. |
| `titularSocioId` | ObjectId → socios \| null | Un socio que es titular de su propia cuenta. |
| `titularExterno` | objeto \| null | Nombre y DNI, si el titular no es tutor ni socio. |
| `iban` | string | |
| `createdAt`, `updatedAt` | date | |

**Validación:** exactamente uno de los tres campos de titular (en el servicio).

---

## 4. Decisiones cerradas

| # | Decisión | Motivo |
|---|---|---|
| D-01 | Un usuario tiene un solo rol. | Permisos simples de razonar. Un tutor responsable tiene dos cuentas. |
| D-02 | Alta por invitación. No hay registro abierto. | Control del admin sobre quién entra. |
| D-03 | El correo se normaliza en el servicio y el esquema lo refuerza. | El login debe buscar con el mismo formato con que se guardó. |
| D-04 | La relación tutor-socio vive en `socios.tutores`. | El vínculo pertenece al socio. Una sola fuente de verdad. |
| D-05 | La pertenencia a sección se modela como periodos, no como campo. | Permite historial y varias secciones a la vez. |
| D-06 | Sin subidas automáticas de sección. El admin propone y confirma. | Un error automático en un grupo con menores es un problema real. |
| D-07 | Un socio puede estar en varias secciones a la vez. **Limitada por D-39:** el modelo lo admite, pero este grupo no lo permite. | Caso de deportes y multi-unidad. El modelo no lo impide. |
| D-08 | Lotes de movimientos: cada socio en su propia transacción. Los fallos se informan y el lote continúa. | Un error puntual no debe bloquear a los demás. |
| D-09 | La auditoría registra un evento por movimiento. | Una sola consulta responde "qué le pasó a este socio". |
| D-10 | El motivo va en la auditoría, no en la asignación. | La asignación describe la estancia. El motivo describe el hecho. |
| D-11 | El motivo es un enum cerrado, sin texto libre. | Evita datos sensibles y facilita los informes. |
| D-12 | Las bajas no llevan motivo. | Es un hecho administrativo. |
| D-13 | El mes de prueba es un estado del socio. La asignación no se cierra al terminar la prueba. | La sección no cambia por el estado. |
| D-14 | Las cuentas se crean desde el alta, incluso en prueba. **Aplazada por D-41** hasta que exista el portal de familias. | Algunos niños entran tarde en el curso. |
| D-15 | Las faltas se registran en `inscripciones`. Solo se muestran al admin, sin bloqueo automático. | Un bloqueo por faltas es una decisión humana. |
| D-16 | Los datos médicos quedan fuera del MVP. **Sustituida por D-43.** | Son categoría especial de datos y de menores. Requieren un bloque de seguridad propio. |
| D-17 | Las acampadas se cobran por actividad, no por estado de socio. | Tienen pago propio. |
| D-18 | La cuenta de socio se anonimiza solo a petición del interesado. | La anonimización no es automática: la pide quien tiene derecho sobre el dato. |
| D-19 | Si la cuenta es tutor de un socio activo, no se anonimiza: solo cambia el rol a `familia` y se mantiene el correo. | La familia conserva la visibilidad mientras exista la relación. |
| D-20 | Los datos del socio dado de baja se conservan un mes, para tramitar la baja en otras estructuras. Después se borran o se anonimizan. | Plazo administrativo temporal, no conservación indefinida. |
| D-21 | Al causar baja, el socio pierde el acceso a su propia ficha. La familia conserva la visibilidad por la relación tutor-socio. | La baja revoca el acceso propio, no el vínculo familiar. |
| D-22 | La familia ve las inscripciones del socio hasta la fecha de la baja. El criterio (inscripción o actividad) está pendiente. | La regla de visibilidad está acordada; el corte exacto sigue abierto. |
| D-23 | Contraseñas con Argon2id. | Recomendación OWASP; probado en Windows con binario precompilado. |
| D-24 | Token de invitación de 256 bits, guardado como SHA-256 del token, y enviado en el fragmento del enlace. | El token no debe aparecer en logs ni en el `Referer`; el hash evita leer tokens válidos desde la BD. |
| D-25 | Solo se puede reclamar una invitación de tutor con una cuenta de rol `familia`. | Un adulto no debe usar cuentas con otros permisos para vincularse a un socio. |
| D-26 | Cinco contraseñas incorrectas cancelan la invitación; el contador se incrementa en una operación atómica fuera de la transacción. | Evita probar contraseñas sin límite con un enlace válido. |
| D-27 | La ruta de reclamo aplica límite de peticiones por IP y por correo (complementario al contador). | Mitiga automatización; en MVP es en memoria y por proceso. |
| D-28 | Con el correo nuevo en carrera, el servidor responde `CONFLICTO_RECLAMO` (409) y el cliente reintenta. No hay reintento interno. El reintento usa la **misma invitación** del cliente, que vuelve a `pendiente` al revertirse la transacción fallida. | Flujo explícito y observable; evita una segunda transacción oculta. |
| D-29 | Sesión por cookie `httpOnly`, `Secure`, `SameSite=Strict`, 24 horas sin renovación. | El token no es accesible desde JavaScript, reduciendo el robo por XSS. |
| D-30 | Mensaje genérico para credenciales incorrectas. Estado de la cuenta solo a quien acierta la contraseña. | No revelar existencia/estado de la cuenta a quien no la prueba. |
| D-31 | En un login correcto se crea un documento en `sesiones`, solo tras verificar la contraseña y que la cuenta esté activa, y antes de emitir la cookie. La cookie `sid` lleva un token aleatorio de 256 bits y la base guarda solo su SHA-256. Caduca a las 24 horas sin renovación. Detalle en [la API](../api.md#sesiones-d-29-d-31). | Las sesiones se pueden revocar y una copia de la base no contiene tokens válidos. |
| D-32 | `requiereSesion` comprueba en cada petición que la sesión esté vigente y no revocada y que el usuario siga activo; el rol se lee de la base cada vez. Todos los fallos responden el mismo `401 SESION_NO_VALIDA`. No se actualiza `ultimoUso` en el MVP. Detalle en [la API](../api.md#requieresesion-d-32). | Desactivar una cuenta tiene efecto en la petición siguiente. Dos consultas por petición son aceptables para el volumen del grupo. |
| D-33 | **El origen de la sección lo sustituye D-47.** El control por sección de un responsable se resuelve en el servicio que gestiona el recurso, consultando `secciones.responsableIds` para el `seccionId` de ese recurso. `requiereRol` solo comprueba el rol global. | La sección depende de lo que se pide; un middleware global no puede saberlo y autorizaría de más. |
| D-34 | Una sección puede desactivarse (`activa: false`) conservando sus responsables, para no perder el historial. El servicio que cree actividades (todavía no existe) deberá rechazarlas en secciones inactivas; el modelo no lo garantiza. | La baja de una sección es administrativa: se conserva quién la gestionaba sin borrar el vínculo. |
| D-35 | El campo `orden` es único en la colección `secciones`, garantizado por índice único. Reordenar requiere un procedimiento en dos pasos o una transacción. | Evita órdenes duplicados; un intercambio directo chocaría con el índice mientras la otra sección sigue existiendo. |
| D-36 | `DELETE /api/secciones/:id` solo borra secciones sin referencias. Cuentan como referencia: cualquier asignación de sección (abierta o cerrada), cualquier evento de `auditoria_seccion` que mencione la sección, y cualquier actividad asociada en cualquier estado, incluida cancelada. La comprobación y el borrado van en una misma transacción. Las secciones con historial se desactivan (`activa: false`), no se borran. Solo admin. | Comprobar fuera de la transacción deja huérfanos si entra un alta entre check y borrado; la historia y la auditoría son inmutables. |
| D-37 | `edadMinima` y `edadMaxima` son informativos. El servicio no restringe inscripciones por edad hasta que la junta resuelva si se puede guardar `fechaNacimiento` y con qué base legal. | Depende de `fechaNacimiento`, pendiente de la junta. |
| D-38 | Si una invitación tiene `emailDestino`, solo ese correo puede reclamarla (sin distinguir mayúsculas). Otro correo recibe `INVITACION_NO_VALIDA`, igual que un enlace caducado, y cuenta como intento fallido. Sin `emailDestino`, vale cualquier correo. | Un enlace reenviado o robado no debe servir a otra persona, ni confirmarle que es válido, ni dejarle probar correos sin límite. |
| D-39 | En este grupo, cada socio pertenece a una sola sección a la vez y no hay socios sin sección, salvo las bajas. La regla está en el servicio, no en el esquema. Cambiar de sección cierra una asignación y abre otra en la misma transacción. | Así funciona el grupo, sin impedir que otra asociación permita varias. |
| D-40 | El alta exige nombre, apellidos, fecha de alta y sección. El resto se completa después. | No bloquear el alta por datos que aún no se tienen. La sección se deduce de D-39. |
| D-41 | Un tutor puede no tener cuenta. | De momento es un contacto administrativo; la cuenta llegará con el portal de familias. |
| D-42 | Educandos y scouters son socios, distinguidos por `funcion`. La función no da permisos: los da el rol de la cuenta. | Un único listado, sin mezclar perfil y acceso. |
| D-43 | Se guardan alergias, información médica relevante y medicación necesaria para las actividades, en una colección aparte. Las consultan el admin, todos los scouters y, cuando exista el portal, los tutores de cada socio. Solo el admin las modifica. | En las actividades, cualquier scouter puede tener que atender a un menor de otra sección. Son categoría especial de datos y piden permisos propios. |
| D-44 | Los datos bancarios pertenecen al titular y van en una colección aparte. Solo los ven y modifican los administradores. | Se comparten entre hermanos sin repetirlos, y ver una ficha no implica ver la cuenta. |
| D-45 | Un scouter ve las fichas de los educandos de su sección, sin modificarlas. Del resto de socios ve nombre, función, sección y salud (D-43). Modifica su propia ficha, salvo función, sección, salud y datos bancarios. Las altas, las bajas y los cambios de sección son del admin. | Mínimo acceso a datos de menores, y cada scouter mantiene al día sus propios datos. |
| D-46 | El tutor consulta, pero no modifica: pide los cambios al admin. | Un único responsable de que los datos sean correctos. |
| D-47 | La sección de un scouter sale de la asignación abierta de su ficha, vinculada a su cuenta con `socios.usuarioId`. Sustituye a `secciones.responsableIds` como origen de los permisos. | Con dos fuentes, un cambio a medias dejaría accesos que ya no corresponden. |
| D-48 | La cuenta de un scouter la crea un admin desde su ficha. La contraseña la genera el servidor y se muestra una sola vez. Concreta D-02, cuyo enlace de invitación queda para las familias. | El admin sigue controlando quién entra, con un solo paso. El admin llega a ver esa contraseña: falta una pantalla para cambiarla. |
| D-49 | Una invitación caduca a los siete días. Si caduca, el admin crea otra. | Da margen a la familia sin dejar enlaces válidos mucho tiempo. |

Nota de implementación (punto 5 de la revisión): si el tutor ya estaba vinculado, **la invitación se consume igualmente** y el resultado devuelve `yaVinculado: true`. Así la invitación no queda en un estado ambiguo. `tutores` no tiene `activo`: la revocación se hace solo con `usuarios.activo`.

Nota de seguridad (puntos 1, 2 y 5): la contraseña se verifica **antes** de comprobar `activo` y `rol`, con un único mensaje para quien no la conoce. Cinco fallos cancelan la invitación. El incremento y la cancelación ocurren en **un pipeline atómico** dentro del mismo `findOneAndUpdate`, para que dos fallos concurrentes no se salten el umbral; se escriben fuera de la transacción a propósito, para que persistan aunque la petición falle. La ruta añade un límite complementario de 20 peticiones/15 min por IP y 10/15 min por correo. `INVITACION_NO_VALIDA` y `CUENTA_NO_VINCULABLE` usan el mismo código HTTP (409) para no distinguir estados.

Contrato de errores para el frontend (el código importa; el HTTP no basta):

| Código | HTTP | ¿Reintentar? | Acción cliente |
|---|---:|---|---|
| `CONFLICTO_RECLAMO` | 409 | Sí, misma invitación | Reintentar: la invitación de esta petición volvió a `pendiente` al revertirse la tx. No aplica a una invitación ya consumida por otro reclamo correcto. |
| `CORREO_DUPLICADO` | 409 | Sí, misma invitación | Reintentar: dos reclamos intentaron crear la misma cuenta a la vez y lo detectó el índice único. |
| `INVITACION_NO_VALIDA` | 409 | Solo con el correo de destino | Comprobar que el correo es el que recibió la invitación; si lo es, pedir una nueva al admin. |
| `CREDENCIALES_NO_VALIDAS` | 401 | No con la misma contraseña | Mostrar error y dejar corregir la contraseña. |
| `CUENTA_NO_VINCULABLE` | 409 | No | La cuenta autenticada no puede usarse para esta invitación (rol/estado). |
| `SOCIO_NO_DISPONIBLE` | 409 | No | El socio no existe o está de baja. |
| `DATOS_INVALIDOS` | 400 | No | Corregir datos de entrada. |
| `DEMASIADAS_SOLICITUDES` | 429 | Más tarde | Esperar y reintentar. |
| `ERROR_INTERNO` | 500 | Solo si es transitorio | Error inesperado. |

Un `E11000` de `usuarios.email` se traduce en `CORREO_DUPLICADO`; el de cualquier otro índice (por ejemplo `tutores.usuarioId`) devuelve `500 ERROR_INTERNO` a propósito, para no ocultar un hueco de lógica. Se distingue por `err.keyPattern`, no por el texto del mensaje.

Trade-offs anotados: el límite **por correo** permite una denegación de servicio dirigida (alguien puede agotar el cupo de una familia real usando un correo ajeno); se acepta para el MVP y se mitiga al pasar a Redis. El umbral de 5 está en código, así que cambiarlo altera el comportamiento de invitaciones antiguas; se acepta para el MVP (si cambia, habría que migrar o guardar el umbral en la invitación). La respuesta a un fallo depende de que la invitación siga viva: si se canceló o caducó entre el filtro previo y el contador, se devuelve `INVITACION_NO_VALIDA`. Es aceptable porque quien tiene el enlace ya sabe que existe.

Sobre el reintento de `withTransaction`: si un error transitorio aborta antes del commit, MongoDB revierte **todas** las escrituras de la tentativa y el driver vuelve a ejecutar el callback desde el principio; por eso la segunda ejecución vuelve a encontrar la invitación `pendiente`. Eso está probado con un failpoint que hace fallar el primer `findAndModify` con `WriteConflict (112)`: la segunda ejecución terminó OK y la invitación quedó `usada` y vinculada. El caso `UnknownTransactionCommitResult` (el driver reintenta solo el commit, no el callback) no está demostrado aquí con failpoint; es el comportamiento documentado del driver, pero conviene probarlo antes de darlo por cerrado.

### Contrato: `DELETE /api/secciones/:id`

`DELETE /api/secciones/:id`
- `requiereSesion` + `requiereRol("admin")`
- `200`: borrada (sin cuerpo)
- `404 SECCION_NO_ENCONTRADA`: id no válido o sección inexistente
- `409 SECCION_CON_HISTORIAL`: tiene referencias; sugerir desactivar
- `403 ROL_NO_AUTORIZADO`: no es admin (la sección no se toca)

| Código | HTTP | ¿Reintentar? | Acción cliente |
|---|---:|---|---|
| `SECCION_CON_HISTORIAL` | 409 | No | Desactivar la sección en lugar de borrarla. |
| `SECCION_NO_ENCONTRADA` | 404 | No | Recargar la lista de secciones. |

Nota de concurrencia: una transacción de MongoDB **no bloquea lecturas externas**. Un `countDocuments` / `findOne` dentro de la transacción no ve escrituras no confirmadas de otra sesión, así que la protección depende de que el alta concurrente (asignación, actividad o inscripción) también sea transaccional. Se verificará con peticiones simultáneas; si queda algún hueco, se anotará aquí.

Nota de histórico: `auditoria_seccion` es inmutable. Una sección que llegó a tener un evento, aunque la asignación esté cerrada y el evento sea antiguo, **nunca** se borra: siempre cuenta como referencia. Es la regla querida, no un descuido. Solo se borran las secciones creadas por error y sin uso; para el resto, se desactivan.

### Contrato: `PATCH /api/secciones/:id`

- `requiereSesion` + `requiereRol("admin")`
- Cuerpo (Zod `.strict()`, al menos un campo): `nombre` (`string`, `trim`, `1..80`), `descripcion` (`string | null`, `trim`, max `500`), `activa` (`boolean`). Rechaza `orden` (D-35), `responsableIds` y cualquier otro campo no permitido (`400 DATOS_INVALIDOS`).
- `200`: devuelve la sección actualizada (sin cambios en `responsableIds`).
- `400 DATOS_INVALIDOS`: cuerpo inválido, vacío o con campos no permitidos.
- `404 SECCION_NO_ENCONTRADA`: id no válido o inexistente.
- `403 ROL_NO_AUTORIZADO`: no es admin.

Nota de concurrencia (`PATCH`): `PATCH` no toma write-lock ni usa transacción (es una sola escritura sobre un único documento). La concurrencia con `DELETE` se resuelve por la atomicidad de `findOneAndUpdate` frente a `deleteOne` (verificado en `prueba-actualizar-seccion.ts`, caso 9, en ambos órdenes).

---

## 5. Pendientes y responsable de decidir

| Tema | Qué falta decidir | Quién decide |
|---|---|---|
| Datos personales de la ficha | Con qué base legal se guardan apellidos, fecha de nacimiento, DNI, salud y datos bancarios. La política publicada excluye los dos primeros. Incluye confirmar que todos los scouters puedan consultar la salud (D-43). Hasta resolverlo, solo datos inventados. | Junta y protección de datos |
| Responsable de tratamiento | Quién es: asociación, grupo o federación. | Junta, con asesoría si hace falta |
| `secciones.responsableIds` | Con D-47 deja de decidir permisos. Falta retirarlo del modelo y del código cuando se implemente. | Equipo técnico |
| Tutor sin cuenta que recibe una invitación | El reclamo actual crea un tutor nuevo. Debe vincular la ficha existente, o quedaría duplicada. | Equipo técnico |
| Borrado al mes de la baja (D-20) | Si se borra o se anonimiza, y qué pasa con el tutor y la cuenta bancaria cuando no les queda ningún socio. | Junta y equipo técnico |
| Consentimiento | Si el documento actual cubre almacenamiento en plataforma. | Junta |
| Custodia y acceso de tutores | El admin puede revocar el acceso de un tutor. Falta definir los casos reales. | Junta |
| Cuotas, pagos y seguro | Módulo completo. Se diseña más adelante. | Junta |
| Cobro de cancelaciones | Regla según `fechaConfirmacion` frente a `fechaCancelacion`. | Junta |
| Inscripciones futuras tras una baja | `cancelada` o un estado nuevo como `no_asistira`. | Junta |
| Faltas justificadas | Si es un valor propio de `asistencia`. | Responsables |
| Permisos del socio en prueba | Lista exacta de lo que puede hacer. | Junta |
| Concurrencia | Qué pasa si dos admins mueven al mismo socio a la vez. | Equipo técnico |
| Reordenación de secciones | Procedimiento en dos pasos (valor temporal) o transacción para intercambiar `orden` sin chocar con `uq_seccion_orden`. Todavía no está escrito; será trabajo del servicio de secciones. | Equipo técnico |
| Ronda | Modelo completo y relación con actividades. | Junta |
| Invitaciones | Reclamación implementada y probada con peticiones simultáneas. El admin ya las crea desde la API. Falta el límite de peticiones en producción. | Equipo técnico |
| Actividad multi-sección | Creación conjunta desde responsables. Pospuesto. | Junta |
| Verificación de correo | Diferida. Condición para no diferir más: **no cargar datos reales de socios hasta que exista**. Mientras tanto `emailVerificadoEn` queda `null` y el admin lo ve en la ficha. Deuda técnica con esa condición escrita, no un «ya lo haremos». | Producto / Junta |
| Recuperación de contraseña | Mientras no exista la verificación, no puede depender del correo como única prueba de identidad. No cerrado: decidir cómo se resuelve. | Equipo técnico + Producto |
| Índices en producción | Resuelto en parte: la API no los crea, solo comprueba que existan; se crean antes con `db:indices --crear`. Falta decidir en qué paso del despliegue se ejecuta. | Equipo técnico (despliegue) |
| Criterio de visibilidad (D-22) | ¿La familia ve hasta la fecha de inscripción o hasta la fecha de la actividad? | Junta / Responsables |
| Política pública vs modelo | Quitar Google como acceso, apellidos y fecha de nacimiento, y fijar el plazo de conservación. | Junta / protección de datos |
| Coordinadores y protección de menores | Quién es el responsable de protección de menores y qué ve cada monitor. | Junta |
| Cuenta de tutor ya vinculada | Cerrado en esta revisión: consumir la invitación y devolver `yaVinculado: true`. | Equipo técnico |
| Dos invitaciones, mismo correo nuevo | Cerrado y probado en replica set: la transacción perdedora se revierte, su invitación vuelve a `pendiente` y responde 409: `CONFLICTO_RECLAMO` si el choque se detecta dentro de la transacción o `CORREO_DUPLICADO` si lo detecta el índice único (`E11000`); el cliente debe reintentar y el reintento toma la rama de cuenta existente y termina OK. Decisión MVP: **reintenta el cliente**, no el servidor, para mantener la lógica explícita. | Equipo técnico |
| Límite de peticiones en producción | Sustituir el contador en memoria por Redis y configurar `trust proxy` si hay reverse proxy. Tener presente el riesgo de denegación de servicio dirigida por correo. | Equipo técnico (despliegue) |
| Borrado de sección con actividad (D-36) | El rechazo está probado con actividades en los cuatro estados. Falta probar el borrado a la vez que un alta de actividad, que aún no existe y deberá ser transaccional. | Equipo técnico |
| Falsabilidad de pruebas de borrado (D-36) | Caso 1: falsable, verificado quitando la guarda (`200 !== 409`). Caso 3 (actividad): falsable, falla al dejar de contar las canceladas (`200 !== 409`). Caso 2 (sin asignaciones, subcasos `seccionDestinoId` y `seccionOrigenId`): falsable, verificado quitando `auditoria_seccion`, `seccionDestinoId` (`2a` falla `200 !== 409`) y `seccionOrigenId` (`2b` falla `200 !== 409`). Caso 7 (punto de sincronización): falsable, pasa con transacción + write-lock en `secciones` durante el alta (`findOneAndUpdate`) y falla sin transacción. | Equipo técnico |
| Write-lock sobre secciones en el alta | Deuda por contención. Revisar si el volumen crece. | Equipo técnico |
| Concurrencia DELETE vs PATCH (caso 8) | Verificado en `prueba-actualizar-seccion.ts` (caso 9, ambos órdenes con puntos de sincronización): `PATCH` antes de `DELETE` o `DELETE` antes de `PATCH` mantienen el estado consistente (`PATCH` tras `DELETE` responde `404`). | Equipo técnico |
| Hook de sincronización en `src/servicios/` | `borrarSeccion.hooks-test.ts` se mantiene en `src/servicios/` como excepción consciente (se compila en `dist/`, con valor `undefined` en producción y sin importarse el setter desde `app.ts` ni otros módulos de producción). Si se quiere excluir del build más adelante, pasará a inyectarse como parámetro opcional en `borrarSeccion`. | Equipo técnico |

---

## 6. Riesgos y notas

- **Transacciones:** reclamar una invitación, borrar una sección y los futuros movimientos necesitan un replica set. `docker-compose.yml` levanta uno de un solo nodo para desarrollo y otro para pruebas.
- **Índices parciales:** el de `asignaciones_seccion` está verificado en MongoDB 9.0.2 (`unique: true` y `partialFilterExpression: { fechaFin: null }`). El de `inscripciones` sigue **a comprobar** con el mismo criterio.
- **Privacidad:** la política pública del grupo contradice parte del modelo (Google como acceso, apellidos, fecha de nacimiento y plazo de conservación). Hay que alinear una de las dos cosas antes de poner la plataforma en uso.
- **Datos de menores:** cualquier campo libre es una puerta para datos de salud. Los únicos previstos para salud son los de `datos_salud`. `observaciones` es visible para más personas y la web debe avisar de no escribir salud ahí.
- **Verificación de correo:** diferida con una condición: **no cargar ningún dato real de socios hasta que exista**. Mientras tanto `emailVerificadoEn` queda `null` y visible para el admin. Es deuda técnica condicionada, no un «ya lo haremos».
- **Índices:** nunca se borran automáticamente, así que no se usa `syncIndexes()`. La creación automática de Mongoose está desactivada; ver [la guía de MongoDB](../operacion/mongodb.md#índices).