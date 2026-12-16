# Modelo de datos: Plataforma de gestión de asociaciones

**Estado:** borrador de diseño, cerrado a 16/12/2026
**Ámbito:** MVP con el caso inicial del Grupo Scout 291 "Alfa Centauro", diseñado para poder adaptarse a otras asociaciones (clubes deportivos, por ejemplo).

Este documento describe el diseño, no el código. El esquema de Mongoose se escribe a partir de aquí.

---

## 1. Principios

- **Una sola fuente de verdad por dato.** Nada se duplica si puede calcularse con una consulta (por ejemplo, las faltas de un socio se cuentan sobre `inscripciones`, no se guardan en `socios`).
- **Identidad separada del perfil.** El correo y las credenciales viven solo en `usuarios`. Los perfiles (`tutores`, `socios`) referencian al usuario por `_id`.
- **Historial por periodos.** La pertenencia a una sección es un periodo con inicio y fin. No existe un campo "sección actual".
- **Auditoría inmutable.** Los eventos de `auditoria_seccion` solo se insertan. Un error se corrige con un evento nuevo, nunca editando el antiguo.
- **Datos mínimos.** Solo se guarda lo necesario para gestionar la asociación. Los datos de salud quedan fuera del MVP.

---

## 2. Roles y permisos

| Rol | Puede | No puede |
|---|---|---|
| **Admin** | Crear usuarios e invitaciones, asignar roles, gestionar secciones, mover socios (individual o en lote), crear y modificar actividades de cualquier sección, revocar el acceso de un tutor. | — |
| **Responsable** | Ver todas las secciones. Crear y modificar actividades de sus secciones asignadas. Gestionar pedidos. | Crear o modificar usuarios, dar roles, mover socios. |
| **Familia (tutor)** | Ver calendario y actividades, inscribir a sus socios, hacer pedidos, consultar información del grupo. | Gestionar datos que no sean de sus socios. |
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
| `passwordHash` | string | Hash con bcrypt o argon2. Nunca texto plano. |
| `rol` | enum | `admin`, `responsable`, `familia`, `socio`. Un solo valor. |
| `activo` | boolean | Permite desactivar una cuenta sin borrarla. |
| `emailVerificadoEn` | date \| null | Se rellena al confirmar el correo al reclamar la invitación. |
| `ultimoAcceso` | date \| null | |
| `createdAt`, `updatedAt` | date | |

**Índice:** único sobre `email`.

### 3.2 `tutores`

Perfil de un adulto responsable de uno o más socios.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `usuarioId` | ObjectId → usuarios | |
| `nombre`, `apellidos`, `telefono` | string | |
| `dni` | string | **Por revisar** (ver sección 6). |
| `direccion` | objeto | **Por revisar.** |
| `activo` | boolean | |
| `createdAt`, `updatedAt` | date | |

La relación tutor-socio **no** se guarda aquí. Vive en `socios.tutores`.

### 3.3 `socios`

Miembros de la asociación, sean menores o mayores de edad.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `usuarioId` | ObjectId → usuarios \| null | Solo si tiene cuenta propia (mayores de edad). `null` en menores. |
| `tutores` | ObjectId[] → tutores | **Fuente de verdad** de la relación tutor-socio. |
| `nombre` | string | |
| `apellidos` | string | **Pendiente.** Su política de privacidad dice que no se guardan en el área privada. |
| `fechaNacimiento` | date | **Pendiente.** Su política dice que no se guarda. Necesaria para avisar de cambios de edad. |
| `estado` | enum | `prueba`, `activo`, `baja`. |
| `fechaAlta` | date | |
| `fechaFinPrueba` | date \| null | |
| `createdAt`, `updatedAt` | date | |

**Fuera del modelo, a propósito:** `seccionActualId` (la sección vive en `asignaciones_seccion`), `fechaBaja` (la baja vive en `auditoria_seccion`), `datosAdicionales` (puerta de entrada de datos de salud).

### 3.4 `secciones`

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `nombre` | string | Por ejemplo: Manada, Sección Scout. |
| `descripcion` | string | |
| `responsableIds` | ObjectId[] → usuarios | **Fuente de verdad** de qué responsable gestiona qué sección. |
| `activa` | boolean | |
| `orden` | number | Para mostrarlas en orden. |
| `createdAt`, `updatedAt` | date | |

### 3.5 `asignaciones_seccion`

Periodo en el que un socio pertenece a una sección. Un socio puede tener varias asignaciones abiertas a la vez, en secciones distintas.

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `socioId` | ObjectId → socios | |
| `seccionId` | ObjectId → secciones | |
| `fechaInicio` | date | |
| `fechaFin` | date \| null | `null` significa que la asignación sigue abierta. |

**Validación:** `fechaFin >= fechaInicio` (en el servicio).

**Índice único parcial:** sobre `{socioId, seccionId}`, con filtro para asignaciones abiertas. **A comprobar** en la documentación de la versión de MongoDB que usemos, porque no está verificado que el filtro con `fechaFin: null` funcione como esperamos.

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

**Pendiente de diseñar.** Lo acordado: el admin genera un enlace de un solo uso y caducidad corta, ligado a una ficha de socio (`socioId`). El enlace se guarda hasheado. Cada tutor necesita su propia invitación.

### 3.10 `rondas`

**Pendiente de diseñar.** Periodo de referencia configurable (un curso scout, una temporada deportiva). Afecta a cuotas e inscripciones, no a la pertenencia a una sección.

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
| D-07 | Un socio puede estar en varias secciones a la vez. | Caso de deportes y multi-unidad. El modelo no lo impide. |
| D-08 | Lotes de movimientos: cada socio en su propia transacción. Los fallos se informan y el lote continúa. | Un error puntual no debe bloquear a los demás. |
| D-09 | La auditoría registra un evento por movimiento. | Una sola consulta responde "qué le pasó a este socio". |
| D-10 | El motivo va en la auditoría, no en la asignación. | La asignación describe la estancia. El motivo describe el hecho. |
| D-11 | El motivo es un enum cerrado, sin texto libre. | Evita datos sensibles y facilita los informes. |
| D-12 | Las bajas no llevan motivo. | Es un hecho administrativo. |
| D-13 | El mes de prueba es un estado del socio. La asignación no se cierra al terminar la prueba. | La sección no cambia por el estado. |
| D-14 | Las cuentas se crean desde el alta, incluso en prueba. | Algunos niños entran tarde en el curso. |
| D-15 | Las faltas se registran en `inscripciones`. Solo se muestran al admin, sin bloqueo automático. | Un bloqueo por faltas es una decisión humana. |
| D-16 | Los datos médicos quedan fuera del MVP. | Son categoría especial de datos y de menores. Requieren un bloque de seguridad propio. |
| D-17 | Las acampadas se cobran por actividad, no por estado de socio. | Tienen pago propio. |

---

## 5. Pendientes y responsable de decidir

| Tema | Qué falta decidir | Quién decide |
|---|---|---|
| Apellidos y fecha de nacimiento | Si se guardan, y con qué base legal. La política publicada dice que no. | Junta y protección de datos |
| Responsable de tratamiento | Quién es: asociación, grupo o federación. | Junta, con asesoría si hace falta |
| Consentimiento | Si el documento actual cubre almacenamiento en plataforma. | Junta |
| Custodia y acceso de tutores | El admin puede revocar el acceso de un tutor. Falta definir los casos reales. | Junta |
| Cuotas, pagos y seguro | Módulo completo. Se diseña más adelante. | Junta |
| Cobro de cancelaciones | Regla según `fechaConfirmacion` frente a `fechaCancelacion`. | Junta |
| Inscripciones tras una baja | Se cancelan o se avisa al responsable. Pendiente de decidir. | Junta |
| Faltas justificadas | Si es un valor propio de `asistencia`. | Responsables |
| Permisos del socio en prueba | Lista exacta de lo que puede hacer. | Junta |
| Concurrencia | Qué pasa si dos admins mueven al mismo socio a la vez. | Equipo técnico |
| Ronda | Modelo completo y relación con actividades. | Junta |
| Invitaciones | Campos, caducidad y ciclo de vida. | Equipo técnico |
| Actividad multi-sección | Creación conjunta desde responsables. Pospuesto. | Junta |

---

## 6. Riesgos y notas

- **Transacciones:** los cambios de sección necesitan un replica set. El `docker-compose.yml` actual levanta un nodo standalone. Hay que cambiarlo antes de implementar los movimientos.
- **Índices parciales:** los dos índices únicos parciales (asignaciones e inscripciones) están marcados como "a comprobar". Verifica el filtro en la versión de MongoDB que uses antes de darlos por buenos.
- **Privacidad:** la política pública del grupo contradice parte del modelo (Google como acceso, apellidos, fecha de nacimiento). Hay que alinear una de las dos cosas antes de poner la plataforma en uso.
- **Datos de menores:** cualquier campo libre es una puerta para datos de salud. Por eso no hay campos de texto libre en el MVP salvo los que se validan.