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
