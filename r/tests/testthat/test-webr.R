test_that("el sitio webR contiene la misma interfaz, el puente y el paquete", {
  site <- build_webr_site(file.path(tempdir(), "site-test"), webr_url = "https://example.org/webr/")
  for (f in c("index.html", "app.js", "mobile.css", "webr-bridge.js", "webr.css", "fonts/inter-latin-400-normal.woff2",
              "mediaINE/mediaINE.rds", "mediaINE/extdata/snapshots.json"))
    expect_true(file.exists(file.path(site, f)), info = f)
  html <- paste(readLines(file.path(site, "index.html"), encoding = "UTF-8", warn = FALSE), collapse = "\n")
  expect_match(html, 'data-webr="https://example.org/webr/"', fixed = TRUE)
  expect_match(html, "Content-Security-Policy", fixed = TRUE)
  expect_match(html, "Licencia y condiciones de uso", fixed = TRUE)
  expect_lt(regexpr("Content-Security-Policy", html), regexpr("styles.css", html))
  expect_lt(regexpr("webr-bridge.js", html), regexpr("app.js", html))
})

test_that("el paquete exportado para webR responde igual que el instalado", {
  site <- build_webr_site(file.path(tempdir(), "site-bundle"))
  objs <- readRDS(file.path(site, "mediaINE", "mediaINE.rds"))
  env <- new.env(parent = globalenv())
  for (nm in names(objs)) {
    obj <- objs[[nm]]
    if (is.function(obj)) environment(obj) <- env
    assign(nm, obj, envir = env)
  }
  assign(".mediaINE", new.env(parent = emptyenv()), envir = env)
  old <- options(mediaINE.home = file.path(site, "mediaINE"),
                 mediaINE.fetch = function(url) mediaINE:::network_error("sin red"))
  on.exit(options(old))
  out <- env$webr_api("/api/guided", "")
  expect_identical(out[1:2], c("200", "application/json"))
  expect_identical(mediaINE:::json_parse(out[3]), body_json(mediaINE:::api_handle("GET", "/api/guided")))
  expect_identical(env$webr_api("/api/series", "code=IPC290750&n=4")[1], "502")
  expect_identical(env$webr_api("/api/series", "code=IPC290750&n=5")[1], "400")
})

test_that("el intermediario CORS es opcional, solo https y se refleja en CSP, aviso legal y script", {
  site <- build_webr_site(file.path(tempdir(), "site-proxy"), webr_url = "https://example.org/webr/",
                          proxy_url = "https://mediaine.ejemplo.workers.dev/")
  html <- paste(readLines(file.path(site, "index.html"), encoding = "UTF-8", warn = FALSE), collapse = "\n")
  expect_match(html, 'data-proxy="https://mediaine.ejemplo.workers.dev"', fixed = TRUE)
  expect_match(html, "connect-src 'self' https://example.org https://mediaine.ejemplo.workers.dev;", fixed = TRUE)
  expect_false(grepl("servicios.ine.es", sub(".*Content-Security-Policy", "", substr(html, 1, 900))))
  expect_match(html, "intermediario propio", fixed = TRUE)
  plain <- build_webr_site(file.path(tempdir(), "site-plain"), webr_url = "https://example.org/webr/")
  html0 <- paste(readLines(file.path(plain, "index.html"), encoding = "UTF-8", warn = FALSE), collapse = "\n")
  expect_false(grepl("data-proxy", html0, fixed = TRUE))
  expect_false(grepl("intermediario propio", html0, fixed = TRUE))
  for (bad in c("http://x.example", "https://x.example/?a=1", "javascript:alert(1)", "https://x.example/\"", c("a", "b")))
    expect_error(build_webr_site(file.path(tempdir(), "site-bad"), proxy_url = bad), "https")
})

test_that("con intermediario, la consulta se transporta por él pero la procedencia sigue siendo el INE", {
  h <- hit("IPC290750"); seen <- character(0)
  fake <- function(url) { seen <<- c(seen, url); mediaINE:::json_write(payload(h$spec, list(list(2026L, 1L, 2.3, FALSE, 1L)))) }
  old <- options(mediaINE.api_base = "https://mediaine.ejemplo.workers.dev/")
  on.exit(options(old))
  res <- with_fetch(fake, mediaINE:::api_handle("GET", "/api/series", "code=IPC290750&n=4"))
  expect_identical(seen, "https://mediaine.ejemplo.workers.dev/DATOS_SERIE/IPC290750?nult=4")
  expect_identical(body_json(res)$api_url, paste0(mediaINE:::API_BASE, "IPC290750?nult=4"))
})
