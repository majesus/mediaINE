network_error <- function(msg) {
  stop(structure(class = c("mediaINE_network_error", "error", "condition"),
                 list(message = msg, call = NULL)))
}

in_webr <- function() identical(R.version$os, "emscripten")

# Descarga el texto de la API del INE con los mismos límites que server.py:
# 9 segundos y 1 MiB como máximo. La opción `mediaINE.fetch` permite
# sustituir el transporte (pruebas o entornos sin red).
fetch_text <- function(url) {
  custom <- getOption("mediaINE.fetch")
  if (is.function(custom)) return(custom(url))
  old <- options(timeout = 9)
  on.exit(options(old), add = TRUE)
  if (in_webr()) {
    # webR descarga con XMLHttpRequest desde el navegador: rige la política
    # CORS del servidor de origen.
    tmp <- tempfile(fileext = ".json")
    on.exit(unlink(tmp), add = TRUE)
    ok <- tryCatch(utils::download.file(url, tmp, quiet = TRUE, mode = "wb"),
                   error = function(e) network_error(conditionMessage(e)),
                   warning = function(w) network_error(conditionMessage(w)))
    if (!identical(ok, 0L)) network_error("Descarga incompleta")
    size <- file.info(tmp)$size
    if (is.na(size) || size > 1024 * 1024) validation_error("Respuesta demasiado grande")
    return(readBin(tmp, "raw", size))
  }
  con <- tryCatch(url(url, open = "rb", method = "libcurl",
                      headers = c(Accept = "application/json", `User-Agent` = "mediaINE/0.1")),
                  error = function(e) network_error(conditionMessage(e)),
                  warning = function(w) network_error(conditionMessage(w)))
  on.exit(close(con), add = TRUE)
  raw <- tryCatch(readBin(con, "raw", 1024 * 1024 + 1),
                  error = function(e) network_error(conditionMessage(e)))
  if (length(raw) > 1024 * 1024) validation_error("Respuesta demasiado grande")
  raw
}

ine_fetch <- function(url) {
  raw <- fetch_text(url)
  out <- tryCatch(json_parse(raw), mediaINE_json_error = function(e)
    validation_error("El INE no devolvi\u00f3 JSON"))
  out
}

utc_now <- function() {
  x <- format(Sys.time(), "%Y-%m-%dT%H:%M:%S", tz = "UTC")
  paste0(x, "+00:00")
}

# Consulta una serie del catálogo y devuelve la lista validada (mismo
# contrato que /api/series).
query_series <- function(code, n) {
  hit <- series_index()[[code]]
  url <- paste0(API_BASE, code, "?nult=", n)
  # La procedencia que se muestra es siempre la URL oficial del INE; solo el transporte
  # puede pasar por un intermediario (opción `mediaINE.api_base`, usada por la demo webR).
  base <- getOption("mediaINE.api_base")
  fetch_url <- if (is.character(base) && length(base) == 1L && nzchar(base))
    paste0(sub("/+$", "", base), "/DATOS_SERIE/", code, "?nult=", n) else url
  raw <- ine_fetch(fetch_url)
  transform_series(raw, hit$entry, hit$spec, as.integer(n), url, utc_now())
}
