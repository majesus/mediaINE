# Lector y escritor JSON mínimos en R base.
#
# mediaINE no depende de paquetes con código compilado para que el mismo
# código se ejecute sin cambios en R de escritorio y en webR, donde cada
# dependencia adicional obliga a descargar binarios WebAssembly. El lector
# distingue enteros de reales, como el servidor de referencia en Python,
# porque la validación de periodos exige años y códigos enteros.

json_token_pattern <- paste0(
  "\"(?:[^\"\\\\]|\\\\.)*\"",                   # cadena
  "|-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?", # número
  "|true|false|null",
  "|[][{}:,]",
  "|\\S"                                          # cualquier otro carácter: error
)

json_unescape <- function(s) {
  s <- substr(s, 2L, nchar(s) - 1L)
  if (!grepl("\\", s, fixed = TRUE)) return(s)
  # Pares sustitutos 😀 y secuencias \uXXXX.
  hex <- "\\\\u([dD][89abAB][0-9a-fA-F]{2})\\\\u([dD][c-fC-F][0-9a-fA-F]{2})"
  m <- gregexpr(hex, s, perl = TRUE)
  if (m[[1L]][1L] != -1L) {
    regmatches(s, m) <- list(vapply(regmatches(s, m)[[1L]], function(x) {
      hi <- strtoi(substr(x, 3L, 6L), 16L); lo <- strtoi(substr(x, 9L, 12L), 16L)
      intToUtf8(0x10000L + (hi - 0xD800L) * 1024L + (lo - 0xDC00L))
    }, ""))
  }
  # Recorrido explícito para no confundir «\\\\» con el inicio de un escape.
  chars <- strsplit(s, "", fixed = TRUE)[[1L]]
  i <- 1L; n <- length(chars); buf <- character(n); k <- 0L
  while (i <= n) {
    ch <- chars[i]
    if (ch != "\\") { k <- k + 1L; buf[k] <- ch; i <- i + 1L; next }
    if (i == n) stop_json("Escape incompleto en una cadena")
    e <- chars[i + 1L]
    rep <- switch(e, "\"" = "\"", "\\" = "\\", "/" = "/", b = "\b", f = "\f",
                  n = "\n", r = "\r", t = "\t", u = NA_character_,
                  stop_json("Escape no v\u00e1lido en una cadena"))
    if (is.na(rep)) {
      code <- paste(chars[i + 2:5], collapse = "")
      if (!grepl("^[0-9a-fA-F]{4}$", code)) stop_json("Escape \\u no v\u00e1lido")
      rep <- intToUtf8(strtoi(code, 16L))
      i <- i + 6L
    } else {
      i <- i + 2L
    }
    k <- k + 1L; buf[k] <- rep
  }
  paste(buf[seq_len(k)], collapse = "")
}

stop_json <- function(msg) {
  stop(structure(class = c("mediaINE_json_error", "error", "condition"),
                 list(message = msg, call = NULL)))
}

#' @noRd
json_parse <- function(text) {
  if (is.raw(text)) text <- rawToChar(text)
  text <- paste(text, collapse = "\n")
  Encoding(text) <- "UTF-8"
  if (!validUTF8(text)) stop_json("El texto JSON no es UTF-8 v\u00e1lido")
  if (startsWith(text, intToUtf8(0xFEFFL))) text <- substring(text, 2L)
  tokens <- regmatches(text, gregexpr(json_token_pattern, text, perl = TRUE))[[1L]]
  # Comprueba que no queda texto sin tokenizar salvo espacios en blanco.
  rest <- gsub(json_token_pattern, "", text, perl = TRUE)
  if (grepl("\\S", rest)) stop_json("Caracteres no v\u00e1lidos en el JSON")
  n <- length(tokens)
  if (!n) stop_json("JSON vac\u00edo")
  pos <- 1L

  value <- function() {
    if (pos > n) stop_json("JSON incompleto")
    t <- tokens[pos]
    pos <<- pos + 1L
    first <- substr(t, 1L, 1L)
    if (t == "{") {
      out <- list(); keys <- character(0)
      if (pos <= n && tokens[pos] == "}") { pos <<- pos + 1L; names(out) <- character(0); return(out) }
      repeat {
        key <- tokens[pos]
        if (pos > n || substr(key, 1L, 1L) != "\"") stop_json("Se esperaba una clave")
        if (pos + 1L > n || tokens[pos + 1L] != ":") stop_json("Se esperaba \u00ab:\u00bb")
        pos <<- pos + 2L
        k <- json_unescape(key)
        if (k %in% keys) stop_json("Clave duplicada")
        keys <- c(keys, k)
        out[length(out) + 1L] <- list(value())
        if (pos > n) stop_json("Objeto sin cerrar")
        sep <- tokens[pos]; pos <<- pos + 1L
        if (sep == "}") break
        if (sep != ",") stop_json("Se esperaba \u00ab,\u00bb o \u00ab}\u00bb")
      }
      names(out) <- keys
      return(out)
    }
    if (t == "[") {
      out <- list()
      if (pos <= n && tokens[pos] == "]") { pos <<- pos + 1L; return(out) }
      repeat {
        out[length(out) + 1L] <- list(value())
        if (pos > n) stop_json("Lista sin cerrar")
        sep <- tokens[pos]; pos <<- pos + 1L
        if (sep == "]") break
        if (sep != ",") stop_json("Se esperaba \u00ab,\u00bb o \u00ab]\u00bb")
      }
      return(out)
    }
    if (first == "\"") return(json_unescape(t))
    if (t == "true") return(TRUE)
    if (t == "false") return(FALSE)
    if (t == "null") return(NULL)
    if (grepl("^-?[0-9]", t)) {
      if (!grepl("[.eE]", t)) {
        v <- suppressWarnings(as.integer(t))
        if (!is.na(v)) return(v)
      }
      return(as.numeric(t))
    }
    stop_json("Token JSON no v\u00e1lido")
  }
  out <- value()
  if (pos <= n) stop_json("Texto adicional tras el JSON")
  out
}

json_escape <- function(x) {
  x <- enc2utf8(x)
  x <- gsub("\\", "\\\\", x, fixed = TRUE)
  x <- gsub("\"", "\\\"", x, fixed = TRUE)
  x <- gsub("\n", "\\n", x, fixed = TRUE)
  x <- gsub("\r", "\\r", x, fixed = TRUE)
  x <- gsub("\t", "\\t", x, fixed = TRUE)
  if (any(grepl("[\001-\037]", x, perl = TRUE))) {
    m <- gregexpr("[\001-\037]", x, perl = TRUE)
    regmatches(x, m) <- lapply(regmatches(x, m), function(ch)
      vapply(ch, function(c) sprintf("\\u%04x", utf8ToInt(c)), ""))
  }
  paste0("\"", x, "\"")
}

json_number <- function(x) {
  if (is.integer(x)) return(as.character(x))
  if (!is.finite(x)) stop("No se admiten NaN ni infinitos en JSON", call. = FALSE)
  out <- sprintf("%.15g", x)
  if (as.numeric(out) != x) out <- sprintf("%.17g", x)
  # Como Python, un real entero conserva «.0» y no se relee como entero.
  if (!grepl("[.eEn]", out)) out <- paste0(out, ".0")
  out
}

#' @noRd
json_write <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    nm <- names(x)
    if (!is.null(nm)) {
      body <- vapply(seq_along(x), function(i) paste0(json_escape(nm[i]), ":", json_write(x[[i]])), "")
      return(paste0("{", paste(body, collapse = ","), "}"))
    }
    return(paste0("[", paste(vapply(x, json_write, ""), collapse = ","), "]"))
  }
  if (length(x) != 1L) return(json_write(as.list(x)))
  if (is.na(x)) return("null")
  if (is.logical(x)) return(if (x) "true" else "false")
  if (is.numeric(x)) return(json_number(x))
  json_escape(as.character(x))
}
