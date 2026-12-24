# ADR 0002: Entornos separados y configuración fuera del código

**Estado:** aceptada. **Fecha:** 2026-12-23.

## Contexto

El mismo código tiene que funcionar en un equipo de desarrollo, en las pruebas y, más adelante, en un servidor.

Las pruebas borran datos. `NODE_ENV` tenía `development` por defecto: un servidor que lo olvidara arrancaba sin avisar y emitía la cookie de sesión sin `Secure`. Nada impedía tampoco apuntar la API de desarrollo a la base de producción.

## Decisión

1. La configuración entra por variables de entorno. [apps/api/.env.example](../../apps/api/.env.example) las describe. El archivo `.env` es solo para el equipo de desarrollo y no se sube a git.
2. `NODE_ENV` es obligatorio.
3. El nombre de la base debe corresponder con `NODE_ENV`, o la API no arranca:

   | `NODE_ENV` | Nombre de la base |
   |---|---|
   | `development` | termina en `_desarrollo` |
   | `test` | termina en `_pruebas` o `_pruebas_rs` |
   | `production` | tiene nombre y no termina en ninguno de los anteriores |

4. La regla vive en un solo sitio, [entornos.ts](../../apps/api/src/compartido/config/entornos.ts), y la usan la API y la guarda de las pruebas.
5. Cada máquina se prepara con lo que está en el repositorio: versiones en `package.json`, dependencias en el lockfile y MongoDB local en `docker-compose.yml`. Nada depende de rutas ni de servicios instalados a mano.

## Alternativas descartadas

- **`production` como valor por defecto.** Evita el olvido en el servidor, pero un equipo sin configurar actuaría como producción. Exigirlo no deja nada implícito.
- **Valor obligatorio sin regla de nombres.** No detecta que se apunte a la base de otro entorno.
- **Que el código cargue un archivo distinto según el entorno.** Añade lógica y anima a guardar la configuración de producción en el repositorio.

## Consecuencias y límites

- Un entorno mal configurado falla al arrancar, con un mensaje que no muestra la dirección ni la contraseña.
- La regla evita accidentes, **no es una barrera de seguridad**: no detecta una base de producción mal nombrada ni un `NODE_ENV=test` puesto a propósito. En producción harán falta además un servidor y credenciales propios.
- `docker-compose.yml` es solo para desarrollo y pruebas: no tiene usuarios ni contraseñas.
- En un servidor, las variables las definirá la plataforma o el gestor de servicios. Está pendiente de decidir junto con el despliegue.
