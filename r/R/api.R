# Enrutador de la consola: réplica de app() en server.py. Lo usan el servidor
# httpuv de escritorio y el puente de webR, de modo que ambas versiones
# responden exactamente igual a la misma interfaz web.

CSP <- paste("default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self';",
             "connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")

STATIC_FILES <- c(
  "/" = "index.html", "/styles.css" = "styles.css", "/app.js" = "app.js", "/chart.js" = "chart.js",
  "/analysis.js" = "analysis.js", "/labels.js" = "labels.js", "/compare.js" = "compare.js",
  "/legal.js" = "legal.js", "/mobile.js" = "mobile.js", "/mobile.css" = "mobile.css", "/favicon.svg" = "favicon.svg")

MIME <- c(html = "text/html", css = "text/css", js = "text/javascript", svg = "image/svg+xml",
          json = "application/json", woff2 = "font/woff2", rds = "application/octet-stream",
          wasm = "application/wasm", mjs = "text/javascript", data = "application/octet-stream",
          so = "application/octet-stream", gz = "application/octet-stream")

mime_type <- function(path) {
  ext <- tolower(sub(".*\\.", "", basename(path)))
  m <- MIME[ext]
  if (is.na(m)) "application/octet-stream" else unname(m)
}

response <- function(status, type, body, cache = "no-store") {
  if (is.character(body)) body <- charToRaw(enc2utf8(body))
  list(status = as.integer(status), type = type, body = body, cache = cache)
}

reply_json <- function(status, obj) response(status, "application/json", json_write(obj))

STATUS_TEXT <- c("200" = "OK", "400" = "Bad Request", "404" = "Not Found",
                 "405" = "Method Not Allowed", "502" = "Bad Gateway")

response_headers <- function(res, csp = CSP) {
  ctype <- if (startsWith(res$type, "font/")) res$type else paste0(res$type, "; charset=utf-8")
  h <- list(`Content-Type` = ctype, `X-Content-Type-Options` = "nosniff",
            `Referrer-Policy` = "no-referrer", `Cache-Control` = res$cache)
  if (!is.null(csp)) h <- c(list(`Content-Security-Policy` = csp), h)
  h
}

# Equivalente estricto de parse_qs(strict_parsing=True, keep_blank_values=True,
# max_num_fields=2): cualquier campo sin «=» o más de dos campos invalidan la consulta.
parse_query <- function(qs) {
  qs <- sub("^\\?", "", qs)
  if (!nzchar(qs)) stop("consulta vac\u00eda")
  fields <- strsplit(qs, "&", fixed = TRUE)[[1L]]
  if (length(fields) > 2L || any(!grepl("=", fields, fixed = TRUE))) stop("consulta no v\u00e1lida")
  key <- sub("=.*", "", fields); val <- sub("^[^=]*=", "", fields)
  dec <- function(x) utils::URLdecode(gsub("+", " ", x, fixed = TRUE))
  fields_by_key <- split(vapply(val, dec, ""), vapply(key, dec, ""))
  lapply(fields_by_key, unname)
}

#' @noRd
api_handle <- function(method, path, query = "") {
  if (!method %in% c("GET", "HEAD"))
    return(reply_json(405, list(error = "M\u00e9todo no admitido.")))
  if (path %in% names(STATIC_FILES)) {
    name <- STATIC_FILES[[path]]
    file <- pkg_file("www", name)
    return(response(200, mime_type(name), readBin(file, "raw", file.info(file)$size)))
  }
  if (grepl("^/fonts/[A-Za-z0-9-]+\\.woff2$", path)) {
    file <- pkg_file("www", "fonts", basename(path))
    if (file.exists(file))
      return(response(200, "font/woff2", readBin(file, "raw", file.info(file)$size), "public, max-age=604800"))
  }
  if (path == "/api/catalog")
    return(response(200, "application/json", catalog_text()))
  if (path == "/api/guided") {
    body <- paste0("{\"catalog\":", catalog_text(), ",\"presets\":", presets_text(),
                   ",\"snapshots\":", snapshots_text(), "}")
    return(response(200, "application/json", body))
  }
  if (path != "/api/series")
    return(reply_json(404, list(error = "Ruta no disponible.")))
  bad <- reply_json(400, list(error = "Elige una serie y un periodo del cat\u00e1logo."))
  q <- tryCatch(parse_query(query), error = function(e) NULL)
  if (is.null(q) || length(q$code) != 1L || length(q$n) != 1L || length(q) != 2L ||
      !(q$n %in% as.character(LIMITS)) || !grepl("^[A-Z]+[0-9]+$", q$code) ||
      is.null(series_index()[[q$code]]))
    return(bad)
  tryCatch(reply_json(200, query_series(q$code, q$n)),
    mediaINE_network_error = function(e)
      reply_json(502, list(error = "No se pudo consultar el INE. Reint\u00e9ntalo o abre la tabla oficial.")),
    mediaINE_validation_error = function(e)
      reply_json(502, list(error = "La respuesta del INE no se pudo validar. No se muestran datos.")),
    error = function(e)
      reply_json(502, list(error = "La respuesta del INE no se pudo validar. No se muestran datos.")))
}

# Versión para el puente de webR: devuelve estado, tipo y cuerpo como texto.
webr_api <- function(path, query = "") {
  res <- api_handle("GET", path, query)
  body <- rawToChar(res$body)
  Encoding(body) <- "UTF-8"
  c(as.character(res$status), res$type, body)
}
