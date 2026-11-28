# Guías de la comunidad

Esta carpeta guarda guías de pistas y soluciones que comparten los jugadores. Viciódromo las ofrece en la pestaña **Guía** de cada juego, con el botón **Guías de la comunidad**, y las descarga desde acá.

## Qué se puede compartir

Solo guías de **licencia libre**: CC BY-SA, CC BY o CC0. En la práctica son guías descargadas de StrategyWiki o de una wiki de Fandom con licencia libre, con las pistas que les armaste encima, a mano o con IA. Esas pistas son una adaptación del texto original, así que se comparten bajo la misma licencia y con la misma atribución. El archivo exportado ya lo incluye.

No se aceptan copias de GameFAQs, IGN, guías de Steam ni otras páginas guardadas con «Guardar página», ni archivos importados de tu PC. Son copias personales: Viciódromo no las exporta y tampoco pueden subirse acá.

## Cómo sumar una guía

1. En Viciódromo, abrí la guía en la pestaña **Guía** y tocá **Exportar**. Se guarda un archivo `nombre-del-juego.vicioguia.json`.
2. Copialo a esta carpeta con un nombre en minúsculas, sin espacios ni tildes, terminado en `.vicioguia.json`. Por ejemplo, `chrono-trigger.vicioguia.json`.
3. Corré `npm run guias`. Valida todas las guías de la carpeta y regenera `index.json`. Si una guía no tiene licencia libre o no se puede leer, el comando lo avisa y no la suma.
4. Abrí un pull request con el archivo nuevo y el `index.json` actualizado.

Si no usás Git, podés abrir un _issue_ en el repositorio y adjuntar el archivo exportado.

## Formato

`.vicioguia.json` es JSON con `format: "vicioguia"` y `version: 1`. Además incluye:

- `game`: nombre, y si se conocen, `steamAppId` y `mameSet`. Con estos datos Viciódromo encuentra la guía para cada juego.
- `title`, `lang`, `license` y `attribution`.
- `source`: tipo, dirección, autores y licencia del texto original.
- `sections`: los tramos, cada uno con `title`, `solution` (en Markdown) y `questions`. Cada pregunta trae `title`, `hints`, `answerQuote` y `origin` (`manual` o `ai`).

Al importar, Viciódromo no guarda progreso, notas ni traducciones.
