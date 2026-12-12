#' mediaINE: consultas guiadas y trazables de estadísticas oficiales del INE
#'
#' Herramienta independiente y no oficial. Los datos proceden del Instituto
#' Nacional de Estadística (INE) y se reutilizan con licencia CC BY 4.0
#' («Fuente: Sitio web del INE»). El código se distribuye con licencia MIT.
#' Desarrollo técnico: Manuel Jesús Sánchez Franco, con asistencia de
#' inteligencia artificial en tareas de edición de texto y programación.
#'
#' Funciones principales: [run()] abre la consola (escritorio y móvil),
#' [ine_series()] devuelve series validadas como `data.frame`,
#' [ine_catalog()] lista las series admitidas y [build_webr_site()] exporta la
#' versión que ejecuta R en el navegador con webR.
#'
#' El paquete no guarda las consultas. Incluye una copia local fechada de las
#' series de los ejemplos, que se usa solo si el INE no responde y se
#' identifica como «copia local».
#' @keywords internal
"_PACKAGE"
