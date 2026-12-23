# ADR 0003: Estructura modular de la API

- **Estado:** Aceptada
- **Fecha:** 2026-12-23

## Contexto

Actualmente, el código de la API está organizado principalmente por tipo de archivo. Por ejemplo, los modelos se encuentran en `models/`, los servicios en `servicios/` y los middlewares en `middleware/`.

Esta organización hace que los archivos relacionados con una misma funcionalidad estén repartidos por diferentes directorios, dificultando el mantenimiento y la incorporación de nuevos componentes.

Para solucionar este problema, se propone adoptar una organización por módulos funcionales, agrupando los componentes relacionados con una misma responsabilidad.

Esta organización se apoya en tres conceptos:

- **Cohesión:** agrupar lo que pertenece a una misma funcionalidad.
- **Encapsulación:** ocultar los detalles internos del módulo.
- **Interfaz pública:** definir mediante su `index.ts` qué funcionalidades pueden utilizar los demás módulos.

## Decisión

Se propone organizar el código por módulos funcionales, agrupando en cada módulo los archivos relacionados con una misma área del dominio.

La estructura propuesta es:

```text
src/
├── app.ts
├── server.ts
├── modelos.ts
├── herramientas/
├── compartido/
└── modulos/
    ├── usuarios/
    ├── socios/
    ├── auth/
    ├── secciones/
    ├── invitaciones/
    └── actividades/
```

### Reglas de organización y dependencias

1. **Interfaz pública:** cada módulo expondrá un `index.ts` que actuará como su interfaz pública. Los demás módulos deberán importar sus funcionalidades a través de este archivo, evitando acceder directamente a su estructura interna.

2. **Independencia de `compartido/`:** el directorio `compartido/` no podrá depender de ningún módulo funcional. Los módulos funcionales sí podrán utilizar las herramientas y funcionalidades comunes que ofrece `compartido/`.

3. **Dirección de las dependencias:** las dependencias entre módulos funcionales estarán limitadas a las siguientes:
   - `auth` podrá utilizar `usuarios`.
   - `secciones` podrá utilizar `auth`.
   - `invitaciones` podrá utilizar `usuarios` y `socios`.

   Cualquier otra dependencia entre módulos funcionales no estará permitida.

4. **Punto de composición:** los archivos de composición y arranque (`app.ts`, `server.ts` y `modelos.ts`), así como las herramientas de mantenimiento de `herramientas/`, podrán acceder, a través de su `index.ts`, a los módulos que necesiten para cumplir sus responsabilidades.

Estas reglas se aplican a `src/`; las pruebas pueden acceder a los archivos internos de los módulos.

### Excepciones a las reglas de dependencias

Se permiten las siguientes excepciones justificadas:

- **Reclamo de invitaciones:** en una misma transacción escribe en `invitaciones`, que es suya, y en `usuarios`, `socios` y `tutores`, que pertenecen a otros módulos, para garantizar la consistencia de los datos.
- **Borrado de secciones:** lee `actividades`, de otro módulo, sin modificarla, para comprobar que la sección se puede borrar.

Estas excepciones deberán mantenerse limitadas a las operaciones que las justifican, evitando convertirlas en dependencias generales entre módulos.

### Aplicación gradual

No se hará un traslado en bloque del código existente.

- Toda funcionalidad nueva se escribe directamente en su módulo, dentro de `modulos/`.
- El código anterior se queda donde está y se mueve solo cuando haya que modificarlo a fondo.
- Mientras convivan las dos organizaciones, estas reglas se aplican a `modulos/`, y un módulo podrá importar el código antiguo que todavía no tenga módulo propio.
- La comprobación automática de las fronteras con el linter queda aplazada.

## Alternativas descartadas

### Mantener la organización por capas

Se descarta mantener la organización actual por tipo de archivo, ya que los componentes relacionados con una misma funcionalidad continuarían repartidos entre diferentes directorios, dificultando su localización y mantenimiento.

### Separar los módulos en paquetes independientes

Se descarta convertir cada módulo funcional en un paquete independiente, ya que supondría una mayor complejidad de configuración, gestión de dependencias y mantenimiento. Para las necesidades actuales del proyecto, una organización modular dentro de una misma aplicación resulta suficiente.

## Consecuencias

### Positivas

- Mayor cohesión al agrupar los componentes relacionados con una misma funcionalidad.
- Mejor encapsulación mediante interfaces públicas definidas en los `index.ts`.
- Mayor facilidad para localizar, mantener y ampliar las funcionalidades.
- Dependencias entre módulos más claras y controladas.

### Negativas

- La reorganización inicial requiere trasladar archivos y actualizar las rutas de importación.
- Es necesario mantener las interfaces públicas y respetar las reglas de dependencia establecidas.
- Las fronteras no son absolutas: el reclamo de invitaciones y el borrado de secciones quedan como excepciones.
- Las herramientas de linting pueden controlar las importaciones entre módulos, pero no garantizan por sí solas que un módulo no consulte directamente las colecciones de otro.