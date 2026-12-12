WEBR_VERSION <- "0.5.4"
WEBR_URL <- paste0("https://webr.r-wasm.org/v", WEBR_VERSION, "/")

#' Exportar la versión webR de mediaINE
#'
#' Crea un sitio estático con la misma interfaz que la consola, en el que el
#' código de este paquete se ejecuta en el navegador mediante webR (R
#' compilado a WebAssembly). Sirve para probar mediaINE desde un móvil sin
#' instalar nada, por ejemplo publicando la carpeta en GitHub Pages.
#'
#' En el navegador, R solo puede leer la API del INE si esta autoriza el
#' acceso desde otros orígenes (CORS). Si no lo autoriza o no responde, la
#' interfaz recurre, como la versión de escritorio, a la copia local fechada
#' de la misma serie; las series sin copia no pueden consultarse en ese modo.
#'
#' @param dir Carpeta de destino. Se crea si no existe.
#' @param webr_url Dirección base de la distribución de webR. Por defecto, la
#'   versión fijada en el CDN oficial de webR.
#' @param proxy_url Dirección opcional de un intermediario CORS propio (por
#'   ejemplo, el Worker de Cloudflare de la carpeta `worker/` del repositorio). Si se
#'   indica, la demo consulta al INE a través de él y el usuario puede volver
#'   a las copias fechadas con `?copias` en la dirección. Debe ser `https`.
#' @return Invisiblemente, la ruta de la carpeta.
#' @examples
#' site <- build_webr_site(file.path(tempdir(), "mediaINE-webr"))
#' list.files(site)
#' @export
build_webr_site <- function(dir, webr_url = WEBR_URL, proxy_url = NULL) {
  if (!is.null(proxy_url)) {
    if (!is.character(proxy_url) || length(proxy_url) != 1L ||
        !grepl("^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~/-]*)?$", proxy_url))
      stop("`proxy_url` debe ser una direcci\u00f3n https sin par\u00e1metros.", call. = FALSE)
    proxy_url <- sub("/+$", "", proxy_url)
  }
  if (!grepl("/$", webr_url)) webr_url <- paste0(webr_url, "/")
  dir.create(file.path(dir, "fonts"), recursive = TRUE, showWarnings = FALSE)
  dir.create(file.path(dir, "mediaINE", "extdata"), recursive = TRUE, showWarnings = FALSE)
  www <- pkg_file("www")
  assets <- setdiff(unname(STATIC_FILES), "index.html")
  file.copy(file.path(www, assets), dir, overwrite = TRUE)
  file.copy(list.files(file.path(www, "fonts"), full.names = TRUE), file.path(dir, "fonts"), overwrite = TRUE)
  file.copy(file.path(pkg_file("webr"), c("webr-bridge.js", "webr.css")), dir, overwrite = TRUE)
  file.copy(file.path(pkg_file("extdata"), c("catalog.json", "presets.json", "snapshots.json")),
            file.path(dir, "mediaINE", "extdata"), overwrite = TRUE)
  saveRDS(webr_bundle(), file.path(dir, "mediaINE", "mediaINE.rds"), version = 3)
  html <- read_text(file.path(www, "index.html"))
  writeBin(charToRaw(enc2utf8(webr_index(html, webr_url, proxy_url))), file.path(dir, "index.html"))
  writeLines("", file.path(dir, ".nojekyll"))
  invisible(normalizePath(dir, winslash = "/"))
}

# Inserta el puente de webR y su hoja de estilos en el index.html de la consola.
webr_index <- function(html, webr_url, proxy_url = NULL) {
  origin <- sub("^(https?://[^/]+).*$", "\\1", webr_url)
  if (!grepl("^https?://", webr_url)) origin <- ""
  csp <- paste0("default-src 'none'; script-src 'self' ", origin, " 'wasm-unsafe-eval' 'unsafe-eval'; ",
                "worker-src 'self' blob: ", origin, "; connect-src 'self' ", origin,
                " ", if (is.null(proxy_url)) "https://servicios.ine.es" else sub("^(https://[^/]+).*$", "\\1", proxy_url), "; style-src 'self'; font-src 'self'; img-src 'self' data:; ",
                "base-uri 'none'; form-action 'self'")
  meta <- paste0("<meta http-equiv=\"Content-Security-Policy\" content=\"", gsub("  +", " ", csp), "\">",
                 "<meta name=\"mediaine-engine\" content=\"webr\">")
  head <- paste0("<link rel=\"stylesheet\" href=\"./webr.css?v=2\">",
                 "<script src=\"./webr-bridge.js?v=2\" data-webr=\"", webr_url, "\"",
                 if (!is.null(proxy_url)) paste0(" data-proxy=\"", proxy_url, "\""), "></script>")
  # La política de seguridad va justo después de la codificación, antes de
  # cualquier recurso; webR necesita evaluar código ('unsafe-eval').
  charset <- "<meta charset=\"utf-8\">"
  at <- regexpr(charset, html, fixed = TRUE)
  scripts <- regexpr("<script defer", html, fixed = TRUE)
  if (at < 0 || scripts < 0) stop("index.html no tiene la estructura esperada.", call. = FALSE)
  end <- at + nchar(charset)
  out <- paste0(substr(html, 1L, end - 1L), meta, substr(html, end, scripts - 1L), head,
                substr(html, scripts, nchar(html)))
  if (!is.null(proxy_url)) {
    marker <- "<h3>Autor\u00eda y uso de inteligencia artificial</h3>"
    note <- paste0("<p>En esta demo web, las consultas en directo pasan por un intermediario propio ",
                   "(un Worker de Cloudflare) que solo reenv\u00eda las series del cat\u00e1logo de mediaINE y no ",
                   "guarda datos ni consultas. Cloudflare puede registrar datos t\u00e9cnicos de conexi\u00f3n seg\u00fan su ",
                   "pol\u00edtica. Con <code>?copias</code> en la direcci\u00f3n, la demo usa solo las copias locales fechadas.</p>\n      ")
    if (!grepl(marker, out, fixed = TRUE)) stop("index.html no tiene el aviso legal esperado.", call. = FALSE)
    out <- sub(marker, paste0(note, marker), out, fixed = TRUE)
  }
  out
}

# Funciones del paquete listas para cargarse en webR sin instalar el paquete:
# se retira el código de bytes y el entorno del espacio de nombres, que el
# puente restituye en el navegador.
webr_bundle <- function() {
  ns <- environment(webr_bundle)
  keep <- setdiff(ls(ns, all.names = TRUE),
                  c(".__NAMESPACE__.", ".__S3MethodsTable__.", ".packageName", ".mediaINE"))
  out <- list()
  for (nm in keep) {
    obj <- get(nm, envir = ns, inherits = FALSE)
    if (is.function(obj)) {
      fn <- eval(call("function", formals(obj), body(obj)), baseenv())
      environment(fn) <- globalenv()
      out[[nm]] <- fn
    } else if (is.atomic(obj)) {
      out[[nm]] <- obj
    }
  }
  out
}
