# mediaINE

Consola independiente para explorar estadísticas oficiales de España. La consulta guiada funciona en el navegador, sin clave ni IA. Adaptación visual de mediaESS; no depende de mediaESS ni de PenalLab.

## Qué se puede consultar

| Consulta | Territorio | Periodicidad | Tabla |
| --- | --- | --- | --- |
| Población residente al inicio del trimestre, total y por sexo | España, 17 comunidades autónomas, Ceuta y Melilla | Trimestral, personas | [ECP 59238](https://www.ine.es/jaxiT3/Tabla.htm?t=59238) |
| Tasa de paro, para todas las edades y por sexo | España, 17 comunidades autónomas, Ceuta y Melilla | Media anual, % de población activa | [EPA 72988](https://www.ine.es/jaxiT3/Tabla.htm?t=72988) |
| Personas paradas (selector «Ver como») | Mismos territorios y sexos | Media anual, miles de personas | [EPA 66053](https://www.ine.es/jaxiT3/Tabla.htm?t=66053) |
| Población activa (selector «Ver como») | Mismos territorios y sexos | Media anual, miles de personas | [EPA 66021](https://www.ine.es/jaxiT3/Tabla.htm?t=66021) |
| IPC, variación respecto al mismo mes del año anterior (interanual) o respecto al mes anterior (mensual), índice general y los 13 grupos ECOICOP | España | Mensual, % | [IPC 76125](https://www.ine.es/jaxiT3/Tabla.htm?t=76125) |

**01 · Elige una consulta.** El buscador sugiere todas las series del catálogo de mediaINE a medida que escribes. Puedes combinar tema, territorio y categoría (por ejemplo, «paro Andalucía mujeres»), sin necesidad de escribir tildes. **Ver catálogo** muestra la lista completa, organizada por tema. La etiqueta de cada resultado indica qué territorio, categoría y periodicidad se consultarán. Este buscador no explora toda INEbase: para otras tablas, usa el enlace aparte. Las nueve tarjetas de **Ejemplos para empezar** no filtran ni limitan la búsqueda. Úsalas como punto de partida y personaliza la consulta en el paso 02: territorio, periodo y categorías para comparar según lo que admite cada tabla.

Una tarjeta abre al instante una copia fechada de la serie oficial. Al elegir un resultado del catálogo, se usa una copia si existe para esa serie; si no, se consulta al INE automáticamente. Puedes ver y descargar esa copia sin conexión al INE mientras el servidor de mediaINE esté abierto. Cambiar **territorio**, **categoría** o **periodo** solicita automáticamente la serie al INE; **Actualizar en el INE** repite la petición con los filtros actuales. Si el INE no responde y existe una copia de la misma serie, se muestra como copia local con su fecha de extracción. Nunca se muestra una copia de otra serie.

**Filtros disponibles:** 20 territorios × 3 categorías de sexo en población y paro; índice general y 13 grupos en IPC nacional, con variación interanual o mensual como series oficiales independientes (el botón «Ver variación mensual» cambia de una a otra conservando el grupo; la mensual no se deriva de la interanual). Los desplegables no mezclan unidades ni periodicidades: cada consulta de IPC es interanual o mensual, la EPA sigue siendo media anual y la población sigue siendo trimestral. Las opciones están respaldadas por códigos de serie oficiales; pueden faltar observaciones en determinados periodos.

**Fechas de comparación.** Todas las comparaciones usan el mismo periodo exacto para todas las series y territorios: la tabla de cambios indica los dos periodos comparados, el pie de las fuentes declara el rango de periodos con dato de cada serie, la comparación territorial nombra su periodo y, si una serie termina antes que otra, se avisa y su celda muestra un guion; nunca se rellena un hueco ni se alinea con otro periodo.

**Definición y base del dato.** Cada gráfico, tabla, fuente, cita y exportación indica la base estadística del indicador (campo `basis` de `catalog.json`; columna `definicion_base` del CSV y campo `basis` del JSON). En el paro, la tasa es 100 × parados / activos: la base es la población activa de 16 o más años, no la población total, y el INE la publica ya calculada (mediaINE no la recalcula ni promedia tasas de grupos distintos). La población son personas residentes (un stock, no miles ni millones). En «Configura la consulta», el selector **Ver como** permite cambiar la tasa de paro por las personas paradas o la población activa (en miles de personas, como las publica el INE); solo se ofrecen series de las que `tools/descubrir_epa.py` comprobó que la tasa publicada coincide con 100 × parados / activos periodo a periodo, y `tools/incorporar_epa.py` las añade al catálogo a partir de ese informe y `tools/sincronizar_nombres.py` copia del INE el nombre oficial de cada serie (la API rotula distinto en la consulta por tabla y en la consulta por serie, y la aplicación valida la identidad con esta última) (no se suman ni se reconstruyen grupos de edad agregados). El IPC es una variación porcentual (interanual o mensual, base 2025), no un nivel de precios ni una variación acumulada. Dos cifras relativas calcula la aplicación: el peso de cada territorio sobre España en la comparación territorial de población y el porcentaje sobre el total del territorio. **% sobre el total del territorio.** Para población, personas paradas y población activa, con solo «Hombres» y/o «Mujeres» marcados, la opción *Mostrar → % sobre el total del territorio* sustituye las cifras absolutas por 100 × cifra de la categoría / total publicado por el INE para el mismo territorio y periodo (misma tabla; consulta dos series por territorio y no suma ni reconstruye nada). Así los territorios son comparables con independencia de su tamaño, y la diferencia se expresa en puntos porcentuales. Es una composición, no una tasa: el porcentaje de mujeres entre las personas paradas no es la tasa de paro de las mujeres. En la EPA son cocientes de estimaciones muestrales y el error de muestreo no se incorpora. La comparación territorial (19 unidades y España) admite también esta vista (40 consultas) y ordena por porcentaje. Pruebas: `tests/smoke_share.py`.

**Comparar y agrupar.** En Sexo o Grupo del IPC, marca las opciones que quieras superponer, y en **Territorios** marca varios a la vez (por ejemplo, Extremadura y Navarra). El límite es de cuatro líneas en total: territorios × opciones (dos territorios con dos opciones de sexo, o cuatro territorios con una). Cada línea corresponde a una serie independiente del INE, con la misma unidad y periodicidad. Con varios territorios no se calcula la brecha mujeres − hombres (solo tiene sentido dentro de un mismo territorio) y se oculta la comparación con las demás comunidades. Si marcas solo Hombres y Mujeres, el selector **Mostrar** permite pasar de dos líneas al total oficial. En la EPA, el INE divide el total de personas paradas entre el total de personas activas: no es la media simple de las dos tasas ([definición del INE](https://www.ine.es/DEFIne/es/concepto.htm?c=4460)). En población se usa el total publicado. No se fabrican agregados de territorios ni de grupos del IPC; el índice general del IPC existe como serie oficial independiente.

**Cambios y brechas.** Bajo el gráfico, esta sección compara los valores publicados para el último periodo de la consulta con una referencia exacta; no retrocede a otro periodo si falta la observación.

| Indicador | Referencia y cálculo |
|---|---|
| Población residente | Mismo trimestre del año anterior. Diferencia en personas y cambio porcentual respecto a la población inicial, si es mayor que cero. Con la ventana de cuatro trimestres aún no se ve el trimestre de referencia. |
| Tasa de paro | Año anterior. Diferencia en puntos porcentuales. Al superponer hombres y mujeres se muestra también la brecha mujeres menos hombres en el mismo territorio y su cambio si está disponible en ambos años. |
| IPC interanual | Mes anterior. Diferencia en puntos entre dos tasas interanuales, no variación mensual ni inflación acumulada. Entre las series seleccionadas se identifica la mayor tasa del último mes, cuando todas tienen dato. |
| IPC mensual | Mes anterior. Diferencia en puntos entre dos variaciones mensuales; no es la inflación interanual ni la acumulada. La variación mensual incluye efectos estacionales, como las rebajas. |

**Extremos del intervalo y crecimiento.** En paro y en IPC se indica si el último dato es el más alto, el más bajo o cuál es su posición entre las observaciones del intervalo mostrado (mínimo cuatro); no equivale a un récord histórico. En población se calcula el crecimiento medio anual equivalente, 100 × ((final / inicial)^(4 / trimestres) − 1), con al menos un año de intervalo.

**Comparación territorial.** En paro y población, el botón «Comparar con las demás comunidades» consulta en directo las 20 series de la misma categoría y compara el mismo periodo: en paro, la diferencia en puntos porcentuales con España y la posición (1 = tasa más alta); en población, el peso sobre el total de España y la posición por tamaño. Si falta algún territorio, se indica cuál y no se calcula la posición. La EPA es una encuesta: las diferencias pequeñas pueden estar dentro del error de muestreo, que la aplicación no incorpora.

No hay imputación, contraste de significación ni interpretación causal. La app marca si utiliza algún dato que no consta como definitivo. La ficha JSON conserva los periodos, los valores, los estados y las fórmulas del análisis; CSV y SVG se mantienen como salidas de las series originales.

**Publicar un gráfico.** Pasa el puntero por un periodo, tócalo o entra con Tab y usa las flechas para consultar valores exactos y su estado. Los puntos son observaciones publicadas; los tramos son splines de Hermite que preservan la forma, sin crear picos entre observaciones ni unir huecos. No se calculan nuevos datos en los tramos. El gráfico identifica los ejes que no parten de cero. **Descargar gráfico SVG** genera una figura vectorial con leyenda y fuente; CSV y JSON conservan la procedencia de cada serie. Si falla una serie, el gráfico solo recurre a la copia local si están disponibles todas las series seleccionadas; no mezcla resultados en directo y copias.


Las tablas, el gráfico y las exportaciones utilizan el mismo resultado. El CSV usa UTF-8 con BOM, punto y coma y coma decimal; el JSON conserva los números y la ficha de procedencia. Ambos identifican si se usó una copia o una consulta en directo. Se muestran hasta 24 periodos publicados; no se inventan periodos ni valores, no se reagrupan datos y no se interpolan huecos. Un cero publicado es distinto de un dato ausente.

### Cómo interpretar comparaciones y descargas

Al buscar **IPC mensual** se muestran las variaciones frente al mes anterior. Para comparar con el mismo mes del año anterior, busca **IPC interanual**. Cambiar de medida conserva los grupos y el número de meses solicitados.

Si las fechas difieren, la consola indica cuántas tienen datos válidos para todas las series. Puedes desplegar el último periodo común sin perder la observación más reciente. El CSV conserva los registros recibidos en la ventana visible. Las fechas sin registro de origen aparecen con un guion en la tabla y no generan filas artificiales en el CSV. El objeto `coverage` del JSON distingue fechas visibles, periodos comunes y recuentos por serie.

La comparación territorial consulta de nuevo las series. Puedes cancelarla sin perder la ficha. Si cambia un valor o estado, revisa el aviso antes de citarlo y actualiza la ficha si lo necesitas. En el JSON, `territorial_comparison.sources` conserva la procedencia y `reconciliation` distingue coincidencias, discrepancias y casos sin cotejo posible. La clasificación requiere las 19 unidades únicas con valores válidos. La referencia nacional se verifica por separado.

## Paquete de R, versión móvil y demo webR

La carpeta [`r/`](r/README.md) contiene el paquete de R **mediaINE**, preparado para CRAN (todavía no enviado). Distribuye la misma interfaz que `web/`, byte a byte, con **versión de escritorio** y **versión móvil**: por debajo de 720 px se aplican `mobile.css` y `mobile.js` (barra superior fija, ejemplos como índice numerado, navegación inferior por pasos y aviso legal como hoja inferior). La web y el paquete comparten esos archivos, así que no hay diferencias entre ellos.

```r
install.packages("httpuv")
install.packages("r", repos = NULL, type = "source")  # desde la raíz del repositorio
mediaINE::run()                # escritorio; R consulta y valida la API del INE
mediaINE::run(host = "0.0.0.0")  # lo mismo, accesible desde el móvil en la misma wifi
mediaINE::run(mode = "webr")   # R se ejecuta en el navegador con webR
mediaINE::ine_series("IPC290750", n = 12)  # data.frame con procedencia
```

**Demo webR para el móvil:** <https://majesus.github.io/mediaINE/>. R 4.5 (webR 0.5.4) se ejecuta dentro del navegador, sin instalar nada; la primera carga descarga unos 20 MB. Se publica a mano con el flujo *Publicar demo webR* (Actions → Run workflow; Pages con origen «GitHub Actions»).

**Limitación y solución.** El navegador solo deja que R lea la API del INE si el INE lo autoriza (CORS), y no lo hace. Por eso, sin más, la demo muestra las copias locales fechadas (los nueve ejemplos y sus comparadores por sexo) y marca de antemano las opciones «sin copia». Hay dos vías para la consulta en directo: la versión de escritorio (`run()`), que no tiene esa restricción, o un **Worker de Cloudflare opcional** (carpeta [`worker/`](worker/README.md)) que añade el permiso CORS solo para las series del catálogo y solo para la página de la demo, sin claves ni secretos en el repositorio. Guía de despliegue en [`worker/README.md`](worker/README.md) y de publicación (Pages con origen «GitHub Actions», versionado `?v=N`) en [`docs/publicacion.md`](docs/publicacion.md); con la variable de Actions `MEDIAINE_PROXY_URL` definida, la demo consulta en directo y `?copias` en la dirección vuelve a las copias fechadas.

**Pruebas y mantenimiento.** `python r/tools/sync_web.py` copia la interfaz al paquete; `tests/test_r_package.py` y `tests/test_r_parity.py` comprueban la identidad de archivos y la paridad de la validación con `server.py`; `node tests/test_worker.mjs` prueba el Worker; `tests/smoke_mobile.py`, `tests/smoke_webr.py` y `tests/smoke_webr_proxy.py` prueban en Chromium la versión móvil, la demo webR y la demo con intermediario.

## Usar mediaINE en Windows

1. Instala [Python 3.11 o posterior](https://www.python.org/downloads/windows/) si todavía no lo tienes.
2. En esta página de GitHub, pulsa **Code → Download ZIP** y **descomprime todo el ZIP**. Como el repositorio es privado, para descargarlo necesitas acceso a GitHub.
3. En la carpeta descomprimida, haz doble clic en **`Iniciar-mediaINE.bat`**. Se abrirá el navegador con la consola. Si no se abre, copia la dirección que aparece en la ventana (normalmente [http://127.0.0.1:8000](http://127.0.0.1:8000)).
4. Deja abierta esa ventana mientras usas mediaINE. Para terminar, ciérrala o pulsa **Ctrl+C**.

**No necesitas terminal, Docker, cuenta del INE ni clave para consultar.** Necesitas conexión a Internet para actualizar o cambiar la consulta en directo; no para ver las copias iniciales. La dirección local solo funciona en el ordenador que ejecuta la aplicación; no la abras desde el móvil esperando ver la misma sesión.

**Mac, Linux o arranque manual:** en la carpeta del proyecto, ejecuta `python3 iniciar_local.py` (en Windows, `py -3 iniciar_local.py`). Si el puerto 8000 está ocupado, el arranque local elige otro libre y muestra la dirección correcta. Abrir `web/index.html` con doble clic no basta: falta el proceso que consulta al INE.

## Alojar mediaINE para abrirlo desde el móvil

La aplicación no está publicada. Una vez alojada, quien tenga acceso solo necesita abrir su URL en el navegador; no tiene que instalar Python. El código puede seguir en un repositorio privado. **La privacidad de la web depende del control de acceso del alojamiento**, no del repositorio.

| Si dispones de… | Cómo usarlo |
| --- | --- |
| **Nginx y un proceso Python** | Nginx atiende HTTPS y reenvía las peticiones a la aplicación. Nginx no ejecuta Python. |
| **Docker** | El contenedor incluido permite verificar la aplicación localmente y preparar el alojamiento. Para un servicio estable, usa un servidor WSGI de producción. |
| **Solo PHP** | Esta versión no puede ejecutarse tal cual: necesita un proceso Python o un contenedor. |
| **Solo GitHub Pages** | No puede ejecutar la API Python, pero sí la [demo webR](#paquete-de-r-versión-móvil-y-demo-webr), en la que R se ejecuta en el navegador con copias fechadas (y consultas en directo si se configura el [Worker](worker/README.md)). |

<details>
<summary>Configuración para el equipo técnico</summary>

**Nginx + Python (Linux):** ejecuta `server:app` con un servidor WSGI de producción. Por ejemplo, con [Gunicorn](https://docs.gunicorn.org/en/stable/run.html) ya instalado, desde la raíz del proyecto:

```bash
gunicorn --bind 127.0.0.1:8000 server:app
```

Mantenlo como servicio del sistema y configura Nginx en el bloque HTTPS del dominio. Si mediaINE va bajo `/mediaINE/`, el [`proxy_pass` de Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass) con barra final retira ese prefijo antes de enviar la petición:

```nginx
location = /mediaINE {
    return 308 /mediaINE/;
}
location /mediaINE/ {
    proxy_set_header Host $host;
    proxy_pass http://127.0.0.1:8000/;
}
```

Para servir en la raíz de un dominio propio, usa `location /`. Configura autenticación en el proxy o en el alojamiento si la web debe seguir siendo privada. El acceso a INE solo exige salida HTTPS a `servicios.ine.es`.

**Prueba con Docker:** `docker build -t mediaine .`, después `docker run --rm -p 127.0.0.1:8000:8000 mediaine`. Abre [http://127.0.0.1:8000](http://127.0.0.1:8000). El contenedor de este repositorio usa el servidor de desarrollo; para producción, ejecuta `server:app` con WSGI de producción y HTTPS.

**Por qué hay un servidor:** en las pruebas, el INE atendió la consulta pública, pero no devolvió el permiso de origen cruzado que el navegador necesita para leerla desde otro dominio (CORS). La interfaz de mediaINE consulta su propia ruta `api/`; el servidor solo pide [series oficiales](https://www.ine.es/dyngs/DAB/es/index.htm?cid=1100) que figuran en el catálogo, con límites definidos. No admite URLs arbitrarias, no guarda claves ni usa servicios de terceros.

</details>

## Protocolo para ampliar el catálogo

1. Confirma la tabla vigente, operación, universo, referencia geográfica, periodo, unidad y posibles notas de revisión en INEbase.
2. Cruza el código de la serie en `DATOS_TABLA/<tabla>` con `DATOS_SERIE/<código>`. Introduce nombre literal, código de unidad y escala en `catalog.json`; solo añade cruces observados.
3. Comprueba periodos, marcadores de secreto/ausencia y que la vista no convierta tasas en recuentos. El servidor rechaza cambios de nombre, unidad, escala o duplicados; investiga antes de actualizar la ficha.
4. Actualiza `presets.json` si procede y ejecuta `python refresh_snapshots.py` para regenerar las vistas iniciales. Se validan todas las series antes de sustituir la copia. Revisa las fechas de extracción y las notas de cada página de origen antes de incorporar la nueva versión al repositorio.
5. Prueba las tres rutas (tabla, gráfico y exportación) con valores recién obtenidos, y separa incidencias de la fuente de incidencias del código. Ejecuta `python -m unittest discover -s tests -v` y `node --check web/app.js`, `node --check web/chart.js` y `node tests/test_chart.cjs` y `node tests/test_analysis.cjs`, `node tests/test_compare.cjs`; `python tools/listar_series_tabla.py <tabla>` lista los códigos exactos de una tabla; `python tools/descubrir_epa.py` localiza las tablas anuales de parados y activos de la EPA, empareja cada serie con la tasa de paro del catálogo y comprueba, periodo a periodo, que la tasa publicada coincide con 100 × parados / activos dentro del margen de redondeo (genera `descubrimiento_epa.json`; solo se incorporan series emparejadas y validadas); conserva observaciones de contraste con fecha, serie y enlace.

**Prueba de interfaz opcional.** Con Playwright para Python, Chromium y el servidor local activos, ejecuta `python tests/browser_audit.py`. Puedes indicar la ruta del ejecutable en `CHROMIUM` y la URL local en `MEDIAINE_URL`. La prueba usa las copias de referencia y simula respuestas de las series sin depender de la disponibilidad del INE.

## Asistentes opcionales

No se incluyen Ollama, un modelo de pago ni el MCP oficial en esta primera versión. La aplicación consulta la API pública directamente desde su propio servidor. Un asistente futuro podría proponer filtros sin calcular los datos. Si se incorpora una clave aportada por la persona usuaria, se mantendrá solo en memoria de su pestaña y solo se enviará directamente a un proveedor que permita ese acceso web. Nunca llegará al servidor de mediaINE.

El código reutiliza patrones de estilo de [mediaESS](https://github.com/majesus/mediaESS) bajo MIT. Fuente: Instituto Nacional de Estadística (INE). La aplicación es independiente y no está patrocinada por el INE. Las doce copias parciales (las nueve de los ejemplos y sus comparadores por sexo) conservan fecha de extracción, identidad, valores y estado publicados, y enlazan a la tabla y la API de origen. Se reutilizan según el [aviso legal del INE](https://www.ine.es/aviso_legal/).
