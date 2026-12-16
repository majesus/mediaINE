# Réplica de tests/test_server.py para la implementación en R.

ipc <- function() hit("IPC290750")
tr <- function(rows, limit = 4L) {
  h <- ipc()
  mediaINE:::transform_series(payload(h$spec, rows), h$entry, h$spec, limit, "url", "utc")
}

test_that("el catálogo tiene 268 series coherentes", {
  cat <- ine_catalog()
  expect_identical(nrow(cat), 268L)
  expect_identical(as.vector(table(factor(cat$id, unique(cat$id)))), c(60L, 60L, 14L, 14L, 60L, 60L))
  expect_false(anyDuplicated(cat$code) > 0)
  expect_identical(nrow(ine_presets()), 9L)
  expect_true(all(ine_presets()$code %in% cat$code))
})

test_that("los periodos se derivan de los códigos y no de la fecha", {
  expect_identical(mediaINE:::period_label("trimestral", 2026L, 19L)[[1]], "2026-T1")
  expect_identical(mediaINE:::period_label("mensual", 2026L, 1L)[[1]], "2026-01")
  expect_identical(mediaINE:::period_label("anual", 2026L, 28L)[[1]], "2026")
  expect_error(mediaINE:::period_label("anual", 2026L, 22L), class = "mediaINE_validation_error")
  expect_error(mediaINE:::period_label("anual", 2026, 28L), class = "mediaINE_validation_error")
})

test_that("cero, ausencia, secreto y orden se conservan", {
  r <- tr(list(list(2026L, 4L, 99L, TRUE, 1L), list(2026L, 2L, 0L, FALSE, 2L),
               list(2026L, 3L, NULL, FALSE, 1L), list(2026L, 1L, -0.5, FALSE, 3L)))
  expect_identical(lapply(r$points, `[[`, "value"), list(-0.5, 0L, NULL, NULL))
  expect_identical(vapply(r$points, `[[`, "", "status"),
                   c("Avance", "Provisional", "Sin dato", "Secreto estadístico"))
})

test_that("no se fabrican meses y el límite toma los últimos", {
  r <- tr(list(list(2026L, 6L, 2.2, FALSE, 1L), list(2026L, 1L, 2.1, FALSE, 1L),
               list(2026L, 3L, 2.0, FALSE, 1L)), 2L)
  expect_identical(vapply(r$points, `[[`, "", "period"), c("2026-03", "2026-06"))
})

test_that("se rechazan duplicados y cambios de identidad o unidad", {
  expect_error(tr(rep(list(list(2026L, 1L, 2, FALSE, 1L)), 2)), class = "mediaINE_validation_error")
  h <- ipc()
  raw <- payload(h$spec, list())
  for (field in c("COD", "Nombre", "FK_Escala", "FK_Unidad")) {
    alt <- raw; alt[[field]] <- 123L
    expect_error(mediaINE:::transform_series(alt, h$entry, h$spec, 4L, "url", "utc"),
                 class = "mediaINE_validation_error")
  }
  alt <- raw; alt$FK_Unidad <- as.character(h$spec$unit_id)
  expect_error(mediaINE:::transform_series(alt, h$entry, h$spec, 4L, "url", "utc"),
               class = "mediaINE_validation_error")
})

test_that("se validan recuentos de personas y tasas de paro", {
  pop <- hit("ECP320")
  expect_error(mediaINE:::transform_series(payload(pop$spec, list(list(2026L, 19L, 1.5, FALSE, 1L))),
                                           pop$entry, pop$spec, 4L, "u", "t"), class = "mediaINE_validation_error")
  paro <- hit("EPA667825")
  expect_error(mediaINE:::transform_series(payload(paro$spec, list(list(2025L, 28L, 101, FALSE, 1L))),
                                           paro$entry, paro$spec, 4L, "u", "t"), class = "mediaINE_validation_error")
})
