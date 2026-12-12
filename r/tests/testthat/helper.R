# Respuesta simulada de DATOS_SERIE, como payload() en tests/test_server.py.
payload <- function(spec, rows) {
  list(COD = spec$code, Nombre = paste0(spec$name, " "), FK_Unidad = spec$unit_id,
       FK_Escala = spec$scale_id,
       Data = lapply(rows, function(r) list(Anyo = r[[1]], FK_Periodo = r[[2]], Valor = r[[3]],
                                            Secreto = r[[4]], FK_TipoDato = r[[5]])))
}

hit <- function(code) mediaINE:::series_index()[[code]]

with_fetch <- function(fun, code) {
  old <- options(mediaINE.fetch = fun)
  on.exit(options(old))
  force(code)
}

body_json <- function(res) mediaINE:::json_parse(rawToChar(res$body))
