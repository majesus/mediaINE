#' Abrir la consola mediaINE
#'
#' Inicia un servidor local con la misma interfaz que la web de mediaINE
#' (versión de escritorio y versión móvil, que se elige según el ancho de la
#' pantalla). Con `mode = "server"`, R consulta la API del INE y valida cada
#' respuesta. Con `mode = "webr"`, se sirve la versión estática en la que R se
#' ejecuta dentro del navegador mediante webR (véase [build_webr_site()]).
#'
#' Para probarla desde un móvil de la misma red local, use `host = "0.0.0.0"`
#' y abra en el móvil la dirección IP del ordenador con el puerto indicado.
#'
#' @param host Dirección de escucha. Por defecto, solo este equipo.
#' @param port Puerto. Si es `NULL`, se usa 8000 o, si está ocupado, otro libre.
#' @param launch.browser Si es `TRUE`, abre el navegador.
#' @param mode `"server"` (R en este equipo) o `"webr"` (R en el navegador).
#' @param block Si es `TRUE`, mantiene el servidor hasta que se interrumpa
#'   (Ctrl+C o Esc). Si es `FALSE`, devuelve el servidor de 'httpuv' para
#'   detenerlo con [httpuv::stopServer()].
#' @param proxy_url Intermediario CORS opcional para `mode = "webr"` (véase [build_webr_site()]).
#' @param webr_url Dirección base de la distribución de webR (solo `mode = "webr"`).
#' @param proxy_url Intermediario CORS opcional para `mode = "webr"` (véase [build_webr_site()]).
#' @return Invisiblemente, el servidor de 'httpuv'.
#' @examples
#' if (interactive()) {
#'   run()
#' }
#' @export
run <- function(host = "127.0.0.1", port = NULL, launch.browser = interactive(),
                mode = c("server", "webr"), block = TRUE, webr_url = WEBR_URL, proxy_url = NULL) {
  mode <- match.arg(mode)
  if (!requireNamespace("httpuv", quietly = TRUE))
    stop("Instale el paquete 'httpuv' para abrir la consola: install.packages(\"httpuv\").", call. = FALSE)
  if (is.null(port)) {
    port <- 8000L
    probe <- tryCatch(httpuv::startServer(host, port, list()), error = function(e) NULL)
    if (is.null(probe)) port <- httpuv::randomPort(host = host) else httpuv::stopServer(probe)
  }
  app <- if (mode == "server") {
    list(call = function(req) {
      res <- api_handle(req$REQUEST_METHOD, req$PATH_INFO, req$QUERY_STRING)
      httpuv_response(req, res, CSP)
    })
  } else {
    site <- build_webr_site(tempfile("mediaINE-webr-"), webr_url = webr_url, proxy_url = proxy_url)
    list(call = function(req) static_handle(site, req))
  }
  server <- httpuv::startServer(host, as.integer(port), app)
  shown <- if (host %in% c("0.0.0.0", "::")) "127.0.0.1" else host
  address <- sprintf("http://%s:%d/", shown, as.integer(port))
  message("mediaINE (", if (mode == "server") "R en este equipo" else "R en el navegador con webR",
          "): ", address)
  if (host %in% c("0.0.0.0", "::"))
    message("Desde otro dispositivo de la misma red, use la IP de este equipo con el puerto ", as.integer(port), ".")
  if (launch.browser) utils::browseURL(address)
  if (!block) return(invisible(server))
  on.exit(httpuv::stopServer(server), add = TRUE)
  message("Pulse Ctrl+C (o Esc en RStudio) para cerrar mediaINE.")
  repeat httpuv::service(100)
}

httpuv_response <- function(req, res, csp) {
  body <- if (identical(req$REQUEST_METHOD, "HEAD")) raw(0) else res$body
  list(status = res$status, headers = response_headers(res, csp), body = body)
}

static_handle <- function(site, req) {
  if (!req$REQUEST_METHOD %in% c("GET", "HEAD"))
    return(httpuv_response(req, reply_json(405, list(error = "M\u00e9todo no admitido.")), NULL))
  path <- utils::URLdecode(req$PATH_INFO)
  if (endsWith(path, "/")) path <- paste0(path, "index.html")
  root <- normalizePath(site, winslash = "/")
  file <- suppressWarnings(normalizePath(file.path(site, path), winslash = "/", mustWork = FALSE))
  if (!startsWith(file, paste0(root, "/")) || !file.exists(file) || dir.exists(file))
    return(httpuv_response(req, reply_json(404, list(error = "Ruta no disponible.")), NULL))
  res <- response(200, mime_type(file), readBin(file, "raw", file.info(file)$size))
  httpuv_response(req, res, NULL)
}
