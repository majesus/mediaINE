# mediaINE para R

Paquete de R de [mediaINE](../README.md): la misma consola de estadísticas
oficiales del INE que la web, con la misma estética y las mismas funciones, en
versión de escritorio y versión móvil. Herramienta independiente y no oficial.

## Instalación (desde este repositorio)

```r
install.packages("httpuv")                        # para abrir la consola
install.packages("r", repos = NULL, type = "source") # desde la raíz del repositorio
```

## Uso

```r
library(mediaINE)

run()                      # consola en el navegador; R consulta y valida la API del INE
run(host = "0.0.0.0")      # accesible desde el móvil en la misma red local
run(mode = "webr")         # versión en la que R se ejecuta dentro del navegador (webR)

ine_catalog()              # 148 series admitidas
ine_series(c("EPA667825", "EPA667687"), n = 8)  # data.frame con procedencia
ine_series("IPC290750", source = "local")         # copia local incluida, sin red
build_webr_site("_site")   # sitio estático publicable (por ejemplo, GitHub Pages)
```

`ine_series()` devuelve una fila por periodo con `value`, `status` (definitivo,
provisional, avance, sin dato o secreto estadístico) y `source` (`"ine"` o
`"copia_local"`). El atributo `provenance` conserva la tabla, la serie y la URL
de la API. Si el INE no responde, `source = "auto"` recurre a la copia fechada de
la misma serie y lo avisa; nunca se sustituye por otra serie.

## Versión webR (móvil, sin instalar nada)

`build_webr_site()` genera la misma interfaz con un puente que resuelve las peticiones `api/` ejecutando en el
navegador el código R de este paquete (webR 0.5.4, R 4.5). La primera carga descarga unos 20 MB. La demo del
proyecto está en <https://majesus.github.io/mediaINE/> y se publica con el flujo *Publicar demo webR* del repositorio.

**Limitación:** el navegador solo permite que R lea la API del INE si esta autoriza el acceso desde otros orígenes
(CORS), y no lo hace. Sin más, la demo usa las copias locales fechadas de los nueve ejemplos y sus comparadores
por sexo, y marca las opciones «sin copia». Dos soluciones: `run()` (versión de escritorio, que consulta cualquier
serie en directo) o un intermediario CORS propio y opcional, que se pasa con `proxy_url`:

```r
build_webr_site("_site", proxy_url = "https://mediaine.usuario.workers.dev")
```

El Worker de Cloudflare está en [`worker/`](../worker/README.md) (solo series del catálogo, solo la página de la
demo como origen, sin claves). Con él, la consulta viaja por el intermediario pero la procedencia que se muestra
sigue siendo la URL oficial del INE, y `?copias` en la dirección vuelve a las copias fechadas. El aviso legal
declara el intermediario cuando está activo.

## Mantenimiento

La interfaz se edita solo en `web/`. Tras cada cambio, ejecute
`python r/tools/sync_web.py`; `tests/test_r_package.py` comprueba que la copia de
`r/inst/www` es idéntica y `tests/test_r_parity.py` compara la validación en R
con `server.py`. Si se modifica `r/R/`, ejecute `python r/tools/ascii_r.py`
(CRAN exige código ASCII fuera de comentarios) y regenere la documentación con
`roxygen2::roxygenise("r")`.

## Licencias

Código: MIT. Datos: Instituto Nacional de Estadística (INE), CC BY 4.0
(«Fuente: Sitio web del INE»). Desarrollo técnico: Manuel Jesús Sánchez Franco,
con asistencia de inteligencia artificial en tareas de edición de texto y
programación.
