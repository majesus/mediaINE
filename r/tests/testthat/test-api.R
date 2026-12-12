api <- function(path, query = "", method = "GET") mediaINE:::api_handle(method, path, query)

test_that("la vista guiada no consulta al INE y contiene las copias de los ejemplos", {
  calls <- 0L
  res <- with_fetch(function(url) { calls <<- calls + 1L; stop("no") }, api("/api/guided"))
  expect_identical(calls, 0L)
  expect_identical(res$status, 200L)
  r <- body_json(res)
  expect_length(r$presets, 9L)
  expect_true(all(vapply(r$presets, `[[`, "", "code") %in% names(r$snapshots)))
  for (s in r$snapshots) {
    expect_identical(s$api_url, paste0(mediaINE:::API_BASE, s$series, "?nult=24"))
    expect_match(s$extracted_at, "\\+00:00$")
  }
})

test_that("la consulta pide exactamente la serie y el periodo del catálogo", {
  h <- hit("IPC290750"); seen <- character(0)
  fake <- function(url) { seen <<- c(seen, url); mediaINE:::json_write(payload(h$spec, list(list(2026L, 1L, 2.3, FALSE, 1L)))) }
  res <- with_fetch(fake, api("/api/series", "code=IPC290750&n=4"))
  expect_identical(seen, paste0(mediaINE:::API_BASE, "IPC290750?nult=4"))
  expect_identical(res$status, 200L)
  expect_identical(res$cache, "no-store")
  r <- body_json(res)
  expect_identical(r$points[[1]]$value, 2.3)
  expect_identical(r$table, 76125L)
})

test_that("las consultas no válidas nunca llegan al INE", {
  calls <- 0L
  with_fetch(function(url) { calls <<- calls + 1L; "{}" }, {
    for (q in c("", "code=EPA000&n=4", "code=IPC290750&n=999999", "code=IPC290750&n=4&n=8",
                "code=https%3A%2F%2Fexample.invalid%2F&n=4", "code=&n=4", "code=IPC290750", "n=4&x=1"))
      expect_identical(api("/api/series", q)$status, 400L)
  })
  expect_identical(calls, 0L)
})

test_that("un fallo del INE no inventa valores", {
  res <- with_fetch(function(url) mediaINE:::network_error("sin red"), api("/api/series", "code=IPC290750&n=4"))
  expect_identical(res$status, 502L)
  expect_null(body_json(res)$points)
  res <- with_fetch(function(url) "<html>", api("/api/series", "code=IPC290750&n=4"))
  expect_identical(res$status, 502L)
  expect_match(body_json(res)$error, "validar")
})

test_that("archivos, métodos y rutas", {
  for (p in c("/", "/app.js", "/legal.js", "/mobile.js", "/mobile.css", "/styles.css", "/api/catalog",
              "/fonts/inter-latin-400-normal.woff2"))
    expect_identical(api(p)$status, 200L)
  expect_identical(api("/", method = "POST")$status, 405L)
  expect_identical(api("/server.py")$status, 404L)
  expect_identical(api("/fonts/../DESCRIPTION")$status, 404L)
  html <- rawToChar(api("/")$body)
  expect_match(html, "Licencia y condiciones de uso", fixed = TRUE)
  expect_match(html, "CC BY 4.0", fixed = TRUE)
  expect_match(html, "Manuel Jesús Sánchez Franco", fixed = TRUE)
  h <- mediaINE:::response_headers(api("/"))
  expect_match(h$`Content-Security-Policy`, "default-src 'none'")
})
