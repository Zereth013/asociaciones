# ADR 0001: Monolito modular en vez de microservicios

**Estado:** aceptada. **Fecha:** 2026-12-10.

## Contexto

Plataforma de gestión de asociaciones, tomando como referencia un grupo scout.

- Personas en el desarrollo del proyecto: 1.
- Tiempo: 2 meses, 4-6 horas al día.
- Carga: muy baja, los usuarios de un solo grupo.
- Qué se quiere: que sirva para otras asociaciones reales sin reescribirlo.

## Decisión

Elijo un backend de Node.js dividido en módulos con fronteras claras y se despliega de una sola pieza, se utiliza un módulo de otro solo lo que exporte su `index.ts`, marcado en el [ADR 0003](0003-estructura-de-modulos.md).

## Alternativas descartadas

- Microservicios: inviable por tiempo a priori, se podrá reflexionar sobre añadirlos más adelante si poseo el tiempo suficiente para hacer varios despliegues, módulos hablando por red en vez de una función como se hará actualmente.
- Monolito sin estructura: difícil de mantener y propenso a errores por acumulación, si escala, es imposible mantener si todo depende de todo, si tocas una cosa, se rompe otra y así sucesivamente.

## Consecuencias

### Qué ganamos

- Modularidad, podemos extraer módulos sin tener grandes errores en el proyecto.
- Fácil de ampliar: para añadir una función nueva, solo hay que añadir su módulo.
- Testeo más fácil y sencillo.
- Depuración más sencilla.

Ejemplo: añadí secciones sin tener que tocar socios.

### Qué pagamos

- Todo depende de que no se caiga la API: en vez de delegar las peticiones a microservicios y librarle de carga de trabajo, se encarga ella sola a todo, es verdad que si falla pedidos por ejemplo, no se cae el login, pero si de verdad se cae la API entera por falta de memoria se cae todo.
- Nadie impide saltos entre `index.ts`: `index.ts` es utilizado para no tener que apuntar directamente a todos y cada uno de los servicios directamente, pero solo podemos utilizar los servicios expuestos en `index`, si se nos pasa modificar el `index` dichos servicios solo se pueden utilizar importándolos directamente, que es justo lo que no quería.
- Si solo pedidos tiene mucho uso, no puedo poner más servidores solo para pedidos: tengo que copiar la API entera. Para un solo grupo no es un problema.