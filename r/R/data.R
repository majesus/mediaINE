# Acceso a los archivos de la aplicación y caché de catálogo.
#
# En R de escritorio los archivos están en el paquete instalado. En webR, el
# puente del navegador los copia al sistema de archivos virtual e indica la
# ruta con la opción `mediaINE.home`.

.mediaINE <- new.env(parent = emptyenv())

API_BASE <- "https://servicios.ine.es/wstempus/js/es/DATOS_SERIE/"
LIMITS <- c(4L, 8L, 12L, 24L)

pkg_file <- function(...) {
  home <- getOption("mediaINE.home")
  if (is.null(home)) home <- system.file(package = "mediaINE")
  if (!nzchar(home)) stop("No se encuentra la instalaci\u00f3n de mediaINE.", call. = FALSE)
  file.path(home, ...)
}

read_text <- function(path) {
  x <- readBin(path, "raw", file.info(path)$size)
  out <- rawToChar(x)
  Encoding(out) <- "UTF-8"
  out
}

cached <- function(key, make) {
  if (!exists(key, envir = .mediaINE, inherits = FALSE)) assign(key, make(), envir = .mediaINE)
  get(key, envir = .mediaINE, inherits = FALSE)
}

catalog_text <- function() cached("catalog_text", function() read_text(pkg_file("extdata", "catalog.json")))
presets_text <- function() cached("presets_text", function() read_text(pkg_file("extdata", "presets.json")))
catalog_raw <- function() cached("catalog", function() json_parse(catalog_text()))
presets_raw <- function() cached("presets", function() json_parse(presets_text()))

# Índice código -> (ficha, serie), equivalente a SERIES en server.py.
series_index <- function() cached("index", function() {
  out <- list()
  for (entry in catalog_raw()) for (spec in entry$series) out[[spec$code]] <- list(entry = entry, spec = spec)
  out
})

# Copia local: si falta o no es un objeto JSON, se comporta como vacía.
snapshots_text <- function() {
  path <- pkg_file("extdata", "snapshots.json")
  txt <- tryCatch(read_text(path), error = function(e) NULL)
  if (is.null(txt)) return("{}")
  parsed <- tryCatch(json_parse(txt), error = function(e) NULL)
  if (!is.list(parsed) || (length(parsed) && is.null(names(parsed)))) return("{}")
  sub("\\s+$", "", txt)
}

snapshots_raw <- function() {
  x <- json_parse(snapshots_text())
  if (!length(x)) structure(list(), names = character(0)) else x
}
