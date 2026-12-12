# mediaINE 0.1.0

* Primera versión del paquete: misma interfaz que la web de mediaINE, con
  versión de escritorio y versión móvil.
* `run()` abre la consola con un servidor local ('httpuv'); `run(mode = "webr")`
  sirve la versión en la que R se ejecuta en el navegador.
* `ine_series()`, `ine_catalog()` e `ine_presets()` ofrecen acceso programático
  con la misma validación que la consola.
* `build_webr_site()` exporta la versión webR como sitio estático.
