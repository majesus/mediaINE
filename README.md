# mediaINE

Consola independiente para explorar estadísticas oficiales de España. La consulta guiada funciona en el navegador, sin clave ni IA. Adaptación visual de mediaESS; no depende de mediaESS ni de PenalLab.

## Qué se puede consultar

| Consulta | Territorio | Periodicidad | Tabla |
| --- | --- | --- | --- |
| Población residente al inicio del trimestre, total y por sexo | España | Trimestral, personas | [ECP 59238](https://www.ine.es/jaxiT3/Tabla.htm?t=59238) |
| Tasa de paro, para todas las edades y por sexo | España, 17 comunidades autónomas, Ceuta y Melilla | Media anual, % de población activa | [EPA 72988](https://www.ine.es/jaxiT3/Tabla.htm?t=72988) |
| IPC, variación respecto al mismo mes del año anterior, índice general y grupo de alimentos y bebidas no alcohólicas | España | Mensual, % | [IPC 76125](https://www.ine.es/jaxiT3/Tabla.htm?t=76125) |

El buscador filtra estas tres consultas y sus 65 series verificadas por código, no todo INEbase. Elige territorio, categoría y hasta 24 periodos publicados. No se inventan periodos, no se reagrupan datos, no se interpolan huecos y no se realizan contrastes de hipótesis. Las tablas de detalle, el gráfico y las exportaciones utilizan el mismo resultado. El CSV usa UTF-8 con BOM, punto y coma y coma decimal; el JSON conserva los números y la ficha de procedencia. Un cero publicado es distinto de un dato ausente. La consulta consigna los datos actuales disponibles en origen, no una copia histórica, y conserva la fecha de extracción UTC y el enlace reproducible.

## Abrir la aplicación

**Usuarios:** una vez alojada, basta abrir la URL de mediaINE. No necesita cuenta, terminal ni instalación para consultar. El repositorio es privado y **no hay una URL publicada**.

**Equipo técnico:** con Python 3.11 o posterior, ejecuta `python server.py` en la raíz y abre `http://127.0.0.1:8000`. No requiere instalar paquetes. No abras directamente `web/index.html`: el navegador necesita la ruta de mismo origen `/api`. Las respuestas de la API oficial que se comprobaron no concedían acceso desde un origen web externo; el servidor únicamente consulta [DATOS_SERIE](https://www.ine.es/dyngs/DAB/es/index.htm?cid=1100) para las series y ventanas permitidas. No admite URLs arbitrarias, no guarda claves ni usa servicios de terceros.

Para alojar el prototipo en un entorno privado, hay un contenedor. Ejemplo: `docker build -t mediaine .` y `docker run --rm -p 127.0.0.1:8000:8000 mediaine`. El servidor incluido está pensado para desarrollo/pruebas. Para el servicio estable, ejecuta `server:app` con un servidor WSGI de producción detrás del proxy HTTPS del equipo (y el control de acceso del alojamiento si sigue siendo privado). GitHub Pages por sí solo no ejecuta la API. Si se aloja en un subdirectorio, el proxy debe enviar a WSGI las rutas con ese prefijo ya retirado.

## Protocolo para ampliar el catálogo

1. Confirma la tabla vigente, operación, universo, referencia geográfica, periodo, unidad y posibles notas de revisión en INEbase.
2. Cruza el código de la serie en `DATOS_TABLA/<tabla>` con `DATOS_SERIE/<código>`. Introduce nombre literal, código de unidad y escala en `catalog.json`; solo añade cruces observados.
3. Comprueba periodos, marcadores de secreto/ausencia y que la vista no convierta tasas en recuentos. El servidor rechaza cambios de nombre, unidad, escala o duplicados; investiga antes de actualizar la ficha.
4. Prueba las tres rutas (tabla, gráfico y exportación) con valores recién obtenidos, y separa incidencias de la fuente de incidencias del código. Ejecuta `python -m unittest discover -s tests -v` y `node --check web/app.js`; conserva observaciones de contraste con fecha, serie y enlace.

## Asistentes opcionales

No se incluyen Ollama, un modelo de pago ni el MCP oficial en esta primera versión. La aplicación consulta la API pública directamente desde su propio servidor. Un asistente futuro podría proponer filtros sin calcular los datos. Si se incorpora una clave aportada por la persona usuaria, se mantendrá solo en memoria de su pestaña y solo se enviará directamente a un proveedor que permita ese acceso web. Nunca llegará al servidor de mediaINE.

El código reutiliza patrones de estilo de [mediaESS](https://github.com/majesus/mediaESS) bajo MIT. Los datos se consultan en el INE; no se redistribuye una copia de sus series en este repositorio.
