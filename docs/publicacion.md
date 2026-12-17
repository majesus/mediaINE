# Publicación de la demo web (GitHub Pages)

`https://majesus.github.io/mediaINE/` **no se publica desde una rama**: se sirve mediante **GitHub Actions**.

## Configuración obligatoria

- **Settings → Pages → Build and deployment → Source: GitHub Actions.** Con el origen «Deploy from a branch», cada fusión en `main` ejecuta la compilación automática de Pages, que publica la raíz del repositorio (donde solo hay `README.md`) y sustituye la demo por el README. Ocurrió el 14 de diciembre de 2026 y se corrigió cambiando el origen.
- La demo solo se actualiza al ejecutar a mano **Actions → «Publicar demo webR» → Run workflow** (`.github/workflows/webr-pages.yml`, `workflow_dispatch`). Fusionar en `main` **no** publica nada: hay que relanzar el flujo después de cada cambio de `web/`, `r/` o `catalog.json`.
- La variable de Actions `MEDIAINE_PROXY_URL` (Settings → Secrets and variables → Actions → Variables; no es un secreto) contiene la dirección del Worker de Cloudflare. Véase [`worker/README.md`](../worker/README.md). Sin ella, la demo usa solo copias fechadas.

## Qué se publica

El flujo instala el paquete R de `r/` y ejecuta `mediaINE::build_webr_site()`, que copia `r/inst/www` (copia idéntica de `web/`, véase más abajo), añade el puente de webR y escribe `index.html`. La raíz del repositorio no interviene.

## Reglas al modificar la interfaz

1. Edita solo `web/` y ejecuta `python r/tools/sync_web.py`; `tests/test_r_package.py` exige que `r/inst/www` sea idéntico.
2. **Sube el parámetro `?v=N` en `web/index.html` de cada archivo que modifiques** (`styles.css`, `mobile.css`, `app.js`, `chart.js`, etc.). Es la única protección frente a la caché de Pages (hasta diez minutos) y del navegador; sin ella, los usuarios siguen viendo la versión anterior (ocurrió con la versión móvil el 14 de diciembre de 2026). Valores vigentes: `styles.css` 21, `mobile.css` 9, `app.js` 19, `chart.js` 6, `analysis.js` 6, `compare.js` 3.
3. Tras fusionar, relanza «Publicar demo webR» y comprueba la página con recarga forzada (Ctrl+F5) o con `?v=2` en la dirección.

## Comprobación rápida

- Settings → Pages debe decir: «Your site was last deployed … by the Publicar demo webR workflow».
- Pestaña Actions: la última ejecución de «Publicar demo webR» debe estar en verde y ser posterior a la última fusión. Una ejecución llamada «pages build and deployment» indica que el origen volvió a «Deploy from a branch».
- La demo debe mostrar la nota «los datos llegan del INE a través de un intermediario propio» y cargar series que no sean de ejemplo.
