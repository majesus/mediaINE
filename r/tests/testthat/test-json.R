test_that("el lector JSON conserva tipos, nulos y caracteres", {
  x <- mediaINE:::json_parse('{"a":1,"b":1.5,"c":null,"d":[true,false],"e":"\\u00e1\\n\\"","f":{},"g":[]}')
  expect_identical(x$a, 1L)
  expect_identical(x$b, 1.5)
  expect_true("c" %in% names(x))
  expect_null(x$c)
  expect_identical(x$d, list(TRUE, FALSE))
  expect_identical(x$e, "á\n\"")
  expect_identical(length(x$f), 0L)
  expect_identical(mediaINE:::json_write(x), '{"a":1,"b":1.5,"c":null,"d":[true,false],"e":"á\\n\\"","f":{},"g":[]}')
})

test_that("el lector JSON rechaza textos no válidos", {
  for (bad in c("", "{", "[1,]", "{\"a\":1,}", "{\"a\" 1}", "nul", "[1] x", "{\"a\":1,\"a\":2}", "'x'"))
    expect_error(mediaINE:::json_parse(bad), class = "mediaINE_json_error")
})

test_that("los archivos incluidos se leen y se reescriben sin pérdida", {
  for (f in c("catalog.json", "presets.json", "snapshots.json")) {
    path <- system.file("extdata", f, package = "mediaINE")
    x <- mediaINE:::json_parse(readBin(path, "raw", file.info(path)$size))
    expect_identical(mediaINE:::json_parse(mediaINE:::json_write(x)), x)
  }
})
