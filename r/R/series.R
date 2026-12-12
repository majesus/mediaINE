#' Catálogo de series de mediaINE
#'
#' Devuelve las series oficiales del INE que admite mediaINE, con su tabla,
#' periodicidad, unidad, territorio y categoría. Son las mismas que ofrece la
#' consola web.
#'
#' @return Un `data.frame` con una fila por serie.
#' @examples
#' cat <- ine_catalog()
#' head(cat[, c("code", "indicator", "territory", "category")])
#' @export
ine_catalog <- function() {
  rows <- lapply(catalog_raw(), function(entry) {
    data.frame(
      id = entry$id, theme = entry$theme, indicator = entry$indicator,
      frequency = entry$frequency, unit = entry$unit, table = entry$table,
      code = vapply(entry$series, `[[`, "", "code"),
      territory = vapply(entry$series, `[[`, "", "territory"),
      category = vapply(entry$series, `[[`, "", "category"),
      official_series_name = vapply(entry$series, `[[`, "", "name"),
      stringsAsFactors = FALSE)
  })
  out <- do.call(rbind, rows)
  rownames(out) <- NULL
  out
}

#' Consultas de ejemplo
#'
#' Las nueve consultas de ejemplo que muestra la consola como tarjetas.
#'
#' @return Un `data.frame` con identificador, código de serie y pregunta.
#' @examples
#' ine_presets()
#' @export
ine_presets <- function() {
  p <- presets_raw()
  data.frame(id = vapply(p, `[[`, "", "id"), code = vapply(p, `[[`, "", "code"),
             title = vapply(p, `[[`, "", "title"), stringsAsFactors = FALSE)
}

#' Series oficiales del INE con su procedencia
#'
#' Consulta una o varias series del catálogo en la API pública del INE y
#' aplica la misma validación que la consola: identidad, unidad y escala de la
#' serie, periodos sin duplicados, secreto estadístico y estado del dato. No
#' se imputan valores ni se crean periodos.
#'
#' @param code Código o códigos de serie del catálogo (por ejemplo,
#'   `"IPC290750"`). Véase [ine_catalog()].
#' @param n Número de periodos publicados más recientes: 4, 8, 12 o 24.
#' @param source `"auto"` consulta el INE y, si no responde, recurre a la copia
#'   local fechada de la misma serie (con un aviso); `"ine"` solo consulta el
#'   INE; `"local"` solo usa la copia local incluida en el paquete.
#' @return Un `data.frame` con una fila por periodo y las columnas `series`,
#'   `territory`, `category`, `period`, `order`, `value`, `status`,
#'   `status_code`, `unit`, `source` (`"ine"` o `"copia_local"`) y
#'   `extracted_at`. El atributo `"provenance"` conserva, por serie, la tabla,
#'   los enlaces oficiales y la URL de la API.
#' @examples
#' # Copia local incluida en el paquete (sin conexión):
#' ine_series("IPC290750", n = 12, source = "local")
#' \donttest{
#' # Consulta en directo; requiere acceso a servicios.ine.es.
#' try(ine_series(c("EPA667686", "EPA667687"), n = 8))
#' }
#' @export
ine_series <- function(code, n = 12, source = c("auto", "ine", "local")) {
  source <- match.arg(source)
  if (!is.character(code) || !length(code) || anyNA(code))
    stop("`code` debe ser un vector de c\u00f3digos de serie.", call. = FALSE)
  if (length(n) != 1L || !(n %in% LIMITS))
    stop("`n` debe ser 4, 8, 12 o 24.", call. = FALSE)
  n <- as.integer(n)
  unknown <- setdiff(code, names(series_index()))
  if (length(unknown))
    stop("Series fuera del cat\u00e1logo: ", paste(unknown, collapse = ", "), call. = FALSE)
  results <- lapply(unique(code), function(cd) series_result(cd, n, source))
  out <- do.call(rbind, lapply(results, series_frame))
  rownames(out) <- NULL
  attr(out, "provenance") <- lapply(results, function(r) r[setdiff(names(r), "points")])
  names(attr(out, "provenance")) <- unique(code)
  out
}

snapshot_for <- function(code, n) {
  snap <- snapshots_raw()[[code]]
  if (is.null(snap) || !identical(snap$series, code) || !is.list(snap$points)) return(NULL)
  snap$requested_periods <- n
  snap$points <- utils::tail(snap$points, n)
  snap$source <- "copia_local"
  snap
}

series_result <- function(code, n, source) {
  if (source == "local") {
    snap <- snapshot_for(code, n)
    if (is.null(snap)) stop("No hay copia local de ", code, ".", call. = FALSE)
    return(snap)
  }
  live <- tryCatch({
    r <- query_series(code, n); r$source <- "ine"; r
  }, error = function(e) e)
  if (!inherits(live, "error")) return(live)
  snap <- if (source == "auto") snapshot_for(code, n)
  if (is.null(snap)) stop("No se pudo obtener ", code, " del INE: ", conditionMessage(live), call. = FALSE)
  warning("El INE no respondi\u00f3 para ", code, "; se usa la copia local extra\u00edda el ",
          snap$extracted_at, ".", call. = FALSE)
  snap
}

series_frame <- function(r) {
  pts <- r$points
  num <- function(x) if (is.null(x)) NA_real_ else as.numeric(x)
  data.frame(
    series = rep(r$series, length(pts)), territory = rep(r$territory, length(pts)),
    category = rep(r$category, length(pts)),
    period = vapply(pts, function(p) p$period, ""),
    order = vapply(pts, function(p) as.integer(p$order), 0L),
    value = vapply(pts, function(p) num(p$value), 0),
    status = vapply(pts, function(p) p$status, ""),
    status_code = vapply(pts, function(p) as.integer(num(p$status_code)), 0L),
    unit = rep(r$unit, length(pts)), source = rep(r$source, length(pts)),
    extracted_at = rep(r$extracted_at, length(pts)), stringsAsFactors = FALSE)
}
