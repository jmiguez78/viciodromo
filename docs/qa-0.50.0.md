# Viciódromo 0.50.0 · QA del 16 de diciembre de 2026

Entorno local de Windows x64, Node 24.12.0 y Electron 45.3.2. Se usaron directorios temporales y juegos de prueba. No se modificó la biblioteca personal.

## Verificación automática

`npm run verify` finalizó con código 0. Pasaron los controles de 49 archivos, 30 módulos y 6 hojas de estilo, además de **202 pruebas de Node y 59 de Playwright**. El conjunto cubre lógica, recorridos de usuario, accesibilidad, imágenes de referencia y rendimiento con 2000 juegos.

- Se verificó el cambio A → B → A tras reiniciar, el borrado con otra guía disponible, la fusión del tramo marcado y la reimportación conservando ediciones.
- Se simuló un fallo de una subpágina y se comprobó que el reintento recupera su posición en el índice, conserva el título editado y evita repetir páginas guardadas.
- Playwright importó un PDF real de dos páginas creado en Chromium y generó una copia independiente. El flujo de reanudación en la interfaz se probó con respuestas simuladas.
- Dos pruebas anteriores intentaban pulsar Limpiar después de eliminar una guía. Ahora verifican que el botón quede oculto porque la posición se limpia automáticamente.
- Se revisaron Biblioteca en tabla y Configuración en Windows. Se incorporaron dos referencias específicas para Windows y se conservaron las referencias de Ubuntu y el umbral de 1 %. No se ejecutó CI de Ubuntu en esta tanda.

## Consultas reales y empaquetado

| Prueba | Resultado |
| --- | --- |
| Super Mario World | Búsqueda manual y lote con dos claves devolvieron el mismo walkthrough. Se detectaron 95 subpáginas. Dos tandas acotadas guardaron 2 y 1. |
| Portal | Se guardaron 20 de 33 subpáginas y después las 13 restantes. Al reabrir sin conexión se leyeron el índice y los 33 tramos. El último quedó bloqueado al marcar el primero. |
| Fandom | Fallout devolvió 12 páginas. También se probaron ausencia de wiki y errores de conexión simulados. |
| Comunidad | El índice remoto respondió HTTP 404. Se cargaron los tres tramos incluidos de Portal mediante el catálogo local. El repositorio remoto requiere publicación o corrección de acceso. |
| Aplicación empaquetada | El portable y el ejecutable descomprimido abrieron con 50 juegos, HTTP 200 y cero errores. Se comprobó el lector PDF con el motor de Node y las dependencias del paquete. |

## Límites

El contador de StrategyWiki mide subpáginas enlazadas desde el índice seleccionado. No certifica la cobertura editorial del juego ni guarda imágenes externas. La reanudación parte de la última tanda guardada. Los PDF escaneados necesitan OCR externo. La nueva versión no puede reconstruir ediciones perdidas antes de la actualización.

Quedan fuera de esta tanda la instalación sobre una versión existente, la actualización desde una publicación remota, un segundo monitor físico, el mando físico, un teléfono por LAN, juegos comerciales en ejecución y consultas de IA con claves reales.
