# Aprendizaje de conexiones al terminar planes

## Resultado
El agente de bloques iniciará una revisión cada vez que un plan termine. Usará el catálogo activo, conexiones anteriores y resultados históricos disponibles para sugerir nuevas combinaciones, conservando cuándo y por qué surgió cada sugerencia.

## Qué se construirá
1. **Activación automática por cierre.** Cada plan completado dejará una tarea persistente de aprendizaje, sin duplicarla por refrescos o solicitudes repetidas. La revisión no dependerá de que alguien abra Block Network.
2. **Contexto histórico verificable.** Revisar el orden efectivo de los bloques, conexiones actuales e históricas, evidencia aprobada y resultados comparables. Los bloques retirados servirán como contexto histórico, pero las nuevas conexiones solo podrán vincular bloques activos.
3. **Aprendizaje sin inventar resultados.** Si el plan termina antes de recibir su medición, registrar que aún falta ese resultado y utilizar solamente el historial disponible. Cuando llegue una medición válida, añadir una nueva revisión sin sobrescribir la anterior.
4. **Sugerencias justificadas.** El modelo propondrá conexiones entre bloques existentes, citando los datos revisados, la razón, las limitaciones y el origen de la propuesta. No podrá inventar bloques, cifras ni evidencia, ni presentar asociaciones como causalidad.
5. **Historial permanente.** Conservar conexiones actuales y los registros existentes. Añadir eventos de conexiones y sugerencias con fecha, motivo, origen y contexto utilizado; nunca reemplazar el historial por el último resultado.
6. **Visibilidad para Dev.** En Block Network, mostrar revisiones en espera/en curso/completadas, falta de resultados, sugerencias y su historial. Separar claramente conexiones de catálogo, secuencias observadas y sugerencias de IA.

## Límites que se conservan
- El revisor actual de propuestas y su aprendizaje de decisiones HR/Dev no se reemplazan.
- Las nuevas conexiones quedan como **sugerencias**, no modifican automáticamente el Action Graph ni planes guardados.
- Se mantienen las reglas de 1–3 bloques, requisitos previos, acompañantes, Basic Needs y Follow-up fijo.
- No cambian puntuaciones, protección del top 15, capacidad activa, costes ni fórmulas financieras.
- El modelo recibe únicamente información agregada permitida; nunca respuestas individuales, nombres ni grupos con menos de cinco respuestas.
- No se generan revisiones masivas del histórico existente al instalarlo: el histórico alimenta los nuevos cierres.

## Detalles técnicos
- Añadir una cola transaccional mediante un trigger de finalización que cubra ambos cierres actuales y planes insertados ya completados. Los resultados posteriores generarán revisiones con claves independientes.
- Consumidor de trabajo activado por eventos, con invocación autenticada, bloqueo persistente, una revisión por ejecución, finalización atómica y protección contra llamadas duplicadas.
- Registrar fallos y pausas por créditos, permisos, rechazos o límites del proveedor; no reenviar automáticamente una generación de resultado desconocido.
- Implementar las reglas de validación como funciones puras con pruebas y usar el SDK de Lovable AI para la nueva llamada, manteniendo intactas las llamadas existentes.
- Guardar instantáneas y eventos inmutables; registrar futuras altas/bajas de conexiones y preservar las fechas y motivos ya disponibles sin inventar fechas anteriores.

## Verificación
- Probar cierre por Follow-up y Coach, inserción completada, repetición de eventos, concurrencia y resultados tardíos.
- Probar que se rechacen conexiones desconocidas, a sí mismas, inactivas, duplicadas o incompatibles con las reglas.
- Comprobar privacidad, persistencia de fechas/motivos y ausencia de cambios financieros o de ranking.
- Ejecutar las pruebas y System Checks; verificar un cierre real y que Dev pueda leer la revisión guardada.
- Confirmar la entrega automática tras publicación; si la plataforma no permite configurar el disparador autenticado, informar ese límite sin presentar una tarea en cola como aprendizaje ejecutado.