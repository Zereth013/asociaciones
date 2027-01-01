# Módulo de asociados: comportamiento y permisos

**Estado:** requisitos acordados el 25/12/2026. Está implementado: el listado, con búsqueda por nombre, filtro por sección y bajas ocultas por defecto; una ficha con los datos personales, de contacto y otros, que se pueden modificar, el estado y la fecha de alta; el alta; la baja, que cierra la sección; y el cambio de sección, con su historial. Falta todo lo demás, incluidos el borrado al mes de la baja, los tutores, los datos bancarios y que un scouter modifique su propia ficha. Los scouters ya pueden consultar, con los límites de «Quién ve qué».

Describe qué debe hacer el módulo y quién ve qué. Los campos y las colecciones están en el [modelo de datos](modelo/README.md). En pantalla se dice «asociado»; en el código y en la base, `socio`.

## Listado

- Es un módulo propio, separado del de secciones.
- Reúne a educandos y scouters, y distingue la función de cada uno.
- Permite buscar y filtrar por sección.
- Las bajas están ocultas por defecto y se pueden mostrar con un filtro.

## Ficha

Cada asociado tiene su ficha, organizada en apartados:

| Apartado | Datos |
|---|---|
| Datos personales | Nombre, apellidos, función, Nº ASDE, DNI, fecha de nacimiento, fecha de alta |
| Contacto | Email, teléfonos, dirección, código postal, municipio |
| Sección | Sección actual, fecha de incorporación e historial |
| Familia | Tutores vinculados |
| Salud | Alergias alimentarias, otras alergias, información médica relevante y medicación necesaria para las actividades |
| Datos bancarios | Titular, DNI del titular y cuenta corriente |
| Otros | Observaciones, talla de camiseta, bono de transporte (sí o no) |

## Alta

Son obligatorios el nombre, los apellidos, la fecha de alta y la **sección**, porque no hay asociados sin sección. La sección corresponde a la edad, pero la elige el administrador: la fecha de nacimiento es opcional al dar de alta y no hay asignación automática (D-06). El resto de los datos se completa después.

## Secciones

- Cada educando y cada scouter pertenece a una sola sección a la vez.
- Al cambiar de sección se cierra la vinculación anterior y se abre otra. Nunca se sobrescribe la anterior.
- Se conserva el historial, con las fechas de inicio y fin de cada vinculación.
- Es la regla de este grupo. La aplica la API, y la estructura de los datos sigue admitiendo varias secciones para otras asociaciones.

## Tutores

- Tienen ficha propia. No se presupone que sean padre y madre.
- Un asociado puede tener hasta dos tutores, y un tutor puede tener varios asociados, por ejemplo hermanos.
- De momento son contactos administrativos, sin cuenta. Podrán tenerla más adelante.

## Datos bancarios

La cuenta es de su titular, que normalmente es un tutor, y no del asociado menor de edad. Varios asociados de una familia pueden compartirla sin repetir los datos. Que el asociado sea mayor de edad no cambia quién es el titular.

## Bajas

La baja cierra la vinculación con la sección. Al cabo de un mes, los datos se borran o se anonimizan (D-20). El historial de secciones se conserva solo dentro de ese límite.

## Quién ve qué

| Datos | Administrador | Scouter | Tutor (futuro) |
|---|---|---|---|
| Listado: nombre, función y sección | Todos | Todos | Sus hijos |
| Datos personales, contacto, familia y otros | Ver y modificar | Ver, educandos de su sección. Ver y modificar, su propia ficha | Ver, solo sus hijos |
| Sección e historial | Ver y cambiar de sección | Ver, educandos de su sección y su propia ficha | Ver, solo sus hijos |
| Salud | Ver y modificar | Ver, todos los asociados | Ver, solo sus hijos |
| Datos bancarios | Ver y modificar | No | Por decidir |

- **Un scouter no modifica las fichas de los educandos**, tampoco las de su sección. Consultar la salud no permite cambiarla.
- Un scouter sí modifica su propia ficha, salvo la función, la sección, la salud y los datos bancarios, que cambia un administrador.
- Solo los administradores dan altas y bajas, cambian la sección o la función de alguien, y modifican la salud y los datos bancarios.
- «Scouter» es el rol `responsable` de la aplicación. Ser scouter en la ficha no da acceso: hace falta una cuenta con ese rol, vinculada a la ficha.
- La sección de un scouter es la que tiene asignada en su ficha. Al cambiar de sección, deja de ver las fichas de los educandos de la anterior, salvo la salud, que la ven todos los scouters.
- El listado muestra a todos los asociados a los scouters para que puedan encontrar la salud de alguien de otra sección, por ejemplo en una actividad conjunta.
- La API comprueba estos permisos en cada petición. Los datos que alguien no puede ver no se le envían; no basta con ocultarlos en la web.
- El tutor no modifica datos. Pide los cambios al administrador, que los actualiza. Mientras no exista el portal de familias, lo pide fuera de la plataforma.

## Por decidir

1. **Si el tutor verá los datos bancarios,** y si depende de que sea el titular. Se decidirá con el portal de familias.
2. **Base legal y política de privacidad.** La política publicada excluye los apellidos y la fecha de nacimiento, y habrá que revisar también DNI, salud, datos bancarios y que todos los scouters puedan consultar la salud. Lo decide la junta. Hasta entonces, solo datos inventados.
