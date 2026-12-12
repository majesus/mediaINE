## Notas para el envío a CRAN (no enviado)

* Paquete nuevo. Sin dependencias con código compilado; 'httpuv' y 'testthat'
  están en Suggests y se comprueban con `requireNamespace()`.
* Ni las pruebas ni los ejemplos acceden a la red: la API del INE se simula
  con la opción `mediaINE.fetch`. El único ejemplo con red está en `\donttest{}`
  y envuelto en `try()`.
* Los datos incluidos (copias fechadas de 12 series del INE, 30 KB) se
  reutilizan con licencia CC BY 4.0 y se atribuyen en la documentación.
* Comprobado con `R CMD check --as-cran` en R 4.3.3 (Ubuntu 24.04).
