# Traducción fiel de period() y transform() de server.py. Las pruebas de
# paridad (tests/test_r_parity.py) comparan ambas salidas con los mismos datos.

validation_error <- function(msg) {
  stop(structure(class = c("mediaINE_validation_error", "error", "condition"),
                 list(message = msg, call = NULL)))
}

is_int <- function(x) is.integer(x) && length(x) == 1L && !is.na(x)

period_label <- function(freq, year, code) {
  if (!is_int(year) || year < 1900L || year > 2200L || !is_int(code))
    validation_error("Periodo no reconocido")
  if (identical(freq, "anual") && code == 28L) return(list(as.character(year), year))
  if (identical(freq, "trimestral") && code >= 19L && code <= 22L)
    return(list(sprintf("%d-T%d", year, code - 18L), year * 4L + code - 19L))
  if (identical(freq, "mensual") && code >= 1L && code <= 12L)
    return(list(sprintf("%d-%02d", year, code), year * 12L + code - 1L))
  validation_error("Periodicidad distinta de la documentada")
}

same_number <- function(x, y) is.numeric(x) && length(x) == 1L && !is.na(x) && x == y

transform_series <- function(raw, entry, spec, limit, url, extracted_at) {
  name <- raw$Nombre
  if (is.null(name)) name <- ""
  if (!is.list(raw) || is.null(names(raw)) ||
      !identical(raw$COD, spec$code) ||
      !is.character(name) || length(name) != 1L || trimws(name) != spec$name ||
      !same_number(raw$FK_Unidad, spec$unit_id) ||
      !same_number(raw$FK_Escala, spec$scale_id) ||
      !is.list(raw$Data) || !is.null(names(raw$Data)))
    validation_error("Ha cambiado la identidad o la unidad de la serie")
  rows <- raw$Data
  labels <- character(length(rows)); orders <- integer(length(rows))
  for (i in seq_along(rows)) {
    row <- rows[[i]]
    if (!is.list(row)) validation_error("Fila no reconocida")
    p <- period_label(entry$frequency, row$Anyo, row$FK_Periodo)
    labels[i] <- p[[1L]]; orders[i] <- p[[2L]]
  }
  if (anyDuplicated(orders)) validation_error("Periodo duplicado en origen")
  keep <- utils::tail(order(orders), limit)
  points <- lapply(keep, function(i) {
    row <- rows[[i]]
    value <- row$Valor; flag <- row$FK_TipoDato; secret <- row$Secreto
    if (!is.logical(secret) || length(secret) != 1L || is.na(secret))
      validation_error("Indicador de secreto no reconocido")
    if (secret) {
      value <- NULL; status <- "Secreto estad\u00edstico"
    } else if (!is.numeric(value) || length(value) != 1L || !is.finite(value)) {
      value <- NULL; status <- "Sin dato"
    } else {
      if (identical(entry$unit, "personas") && (value < 0 || value != trunc(value)))
        validation_error("Recuento de personas no v\u00e1lido")
      if (identical(entry$unit, "miles de personas") && value < 0)
        validation_error("Cifra de personas no v\u00e1lida")
      if (identical(entry$id, "paro") && !(value >= 0 && value <= 100))
        validation_error("Tasa de paro fuera del intervalo 0\u2013100")
      status <- if (is.numeric(flag) && length(flag) == 1L && !is.na(flag) && flag %in% 1:3)
        c("Definitivo", "Provisional", "Avance")[flag] else "Estado no reconocido"
    }
    list(period = labels[i], order = orders[i], value = value, status = status, status_code = flag)
  })
  list(series = spec$code, official_series_name = spec$name, indicator = entry$indicator,
       territory = spec$territory, category = spec$category, frequency = entry$frequency,
       unit = entry$unit, table = entry$table, table_title = entry$table_title,
       table_url = paste0("https://www.ine.es/jaxiT3/Tabla.htm?t=", entry$table),
       series_url = paste0("https://www.ine.es/consul/serie.do?s=", spec$code),
       api_url = url, extracted_at = extracted_at, requested_periods = as.integer(limit),
       points = points)
}
