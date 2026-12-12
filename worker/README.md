# Intermediario CORS para la demo webR (opcional)

Archivo: [`mediaine-proxy.js`](mediaine-proxy.js) (+ [`series.js`](series.js), generado). Es un Worker de
[Cloudflare Workers](https://developers.cloudflare.com/workers/) de solo lectura. Permite que la demo webR
publicada en GitHub Pages consulte al INE en directo, algo que el navegador no puede hacer por sí solo porque
`servicios.ine.es` no envía permiso CORS.

**Qué hace y qué no.** Solo reenvía `GET /DATOS_SERIE/<código>?nult=<4|8|12|24>` para las 148 series del catálogo,
solo responde a la página de `ALLOWED_ORIGINS` (por defecto `https://majesus.github.io`), exige JSON de hasta 1 MiB,
no sigue redirecciones, no guarda datos ni consultas y **no usa claves ni secretos**. La validación de los datos
sigue haciéndola el código R de mediaINE en el navegador. El plan gratuito de Cloudflare (100 000 peticiones al día)
cubre este uso.

## Desplegarlo, paso a paso (unos cinco minutos, sin claves en el repositorio)

1. Crea una cuenta gratuita en <https://dash.cloudflare.com/sign-up> (no hace falta dominio ni tarjeta).
2. En el panel: **Workers & Pages → Create → Create Worker**. Ponle un nombre (por ejemplo, `mediaine`) y pulsa **Deploy**.
3. Pulsa **Edit code**. En el editor hay dos archivos o uno solo, según la versión del panel:
   - Si ves una carpeta de archivos, sustituye el contenido de `worker.js` por el de `mediaine-proxy.js` y crea otro archivo `series.js` con el contenido de `worker/series.js`.
   - Si solo hay un archivo, copia `series.js` encima de `mediaine-proxy.js` (quita la línea `import { SERIES } from "./series.js";`) y pega todo.
4. Comprueba que `ALLOWED_ORIGINS` contiene la dirección exacta de tu página (`https://majesus.github.io`, sin barra final ni ruta) y pulsa **Deploy**.
5. Copia la dirección pública del Worker, del tipo `https://mediaine.<tu-usuario>.workers.dev`. No es una clave: es la dirección que la página usará.
6. En GitHub: **Settings → Secrets and variables → Actions → pestaña Variables → New repository variable**. Nombre `MEDIAINE_PROXY_URL`, valor la dirección del paso 5. (Es una variable, no un secreto, porque la dirección acabará en el código público de la página.)
7. En GitHub: **Actions → «Publicar demo webR» → Run workflow**. Al terminar, abre <https://majesus.github.io/mediaINE/>: la nota bajo el formulario indicará que los datos llegan del INE a través de un intermediario propio y desaparecerán las marcas «sin copia».

**Para desactivarlo:** borra la variable `MEDIAINE_PROXY_URL` y vuelve a ejecutar el flujo, o añade `?copias` a la dirección de la demo para usar solo las copias fechadas sin cambiar nada.

**Para comprobar el Worker** (sustituye la dirección): en una terminal,
`curl -H "Origin: https://majesus.github.io" "https://mediaine.<tu-usuario>.workers.dev/DATOS_SERIE/IPC290750?nult=4"` debe devolver JSON del INE; sin la cabecera `Origin` o con otra, responde 403.

## Mantenimiento

- Si se amplía el catálogo, regenera la lista con `python worker/build_series.py` y vuelve a pegar `series.js` en Cloudflare.
- Pruebas (sin red): `node tests/test_worker.mjs` (comprueba además que `series.js` coincide con `catalog.json`).
- Privacidad: los datos pasan por Cloudflare, que puede registrar datos técnicos de conexión según su política. El aviso legal de la demo lo indica cuando el intermediario está activo.
