test_that("la copia local se devuelve como data.frame con procedencia", {
  x <- ine_series(c("EPA667825", "EPA667687"), n = 8, source = "local")
  expect_s3_class(x, "data.frame")
  expect_identical(nrow(x), 16L)
  expect_true(all(x$source == "copia_local"))
  expect_identical(names(attr(x, "provenance")), c("EPA667825", "EPA667687"))
  expect_error(ine_series("ECP115502", source = "local"), "copia local")
  expect_error(ine_series("XYZ1"), "catálogo")
  expect_error(ine_series("ECP320", n = 5), "4, 8, 12 o 24")
})

test_that("en modo automático, un fallo del INE recurre a la copia de la misma serie", {
  x <- NULL
  with_fetch(function(url) mediaINE:::network_error("sin red"),
             expect_warning(x <- ine_series("IPC290750", n = 4), "copia local"))
  expect_identical(nrow(x), 4L)
  expect_true(all(x$source == "copia_local"))
  expect_error(with_fetch(function(url) mediaINE:::network_error("sin red"), ine_series("IPC290750", source = "ine")))
  expect_error(with_fetch(function(url) mediaINE:::network_error("sin red"), ine_series("ECP115502")), "No se pudo")
})

test_that("la consulta en directo usa la misma validación", {
  h <- hit("ECP320")
  fake <- function(url) mediaINE:::json_write(payload(h$spec, list(
    list(2026L, 19L, 49000000L, FALSE, 1L), list(2026L, 20L, NULL, TRUE, 1L))))
  x <- with_fetch(fake, ine_series("ECP320", n = 4))
  expect_identical(x$period, c("2026-T1", "2026-T2"))
  expect_identical(x$value, c(49000000, NA))
  expect_identical(x$status, c("Definitivo", "Secreto estadístico"))
  expect_true(all(x$source == "ine"))
})
