# Intermediario CORS para la demo webR (opcional)

Archivo: [`mediaine-proxy.js`](mediaine-proxy.js) (+ [`series.js`](series.js), generado). Es un Worker de
[Cloudflare Workers](https://developers.cloudflare.com/workers/) de solo lectura. Permite que la demo webR
publicada en GitHub Pages consulte al INE en directo, algo que el navegador no puede hacer por sí solo porque
`servicios.ine.es` no envía permiso CORS.

**Qué hace y qué no.** Solo reenvía `GET /DATOS_SERIE/<código>?nult=<4|8|12|24>` para las 148 series del catálogo,
solo responde a la página de `ALLOWED_ORIGINS` (por defecto `https://majesus.github.io`), exige JSON de hasta 1 MiB,
no sigue redirecciones (las notifica con un 502 y un campo `detalle`), no guarda datos ni consultas y **no usa claves ni secretos**. La validación de los datos
sigue haciéndola el código R de mediaINE en el navegador. El plan gratuito de Cloudflare (100 000 peticiones al día)
cubre este uso.

## Desplegarlo, paso a paso (unos cinco minutos, sin claves en el repositorio)

1. Crea una cuenta gratuita en <https://dash.cloudflare.com/sign-up> (no hace falta dominio ni tarjeta).
2. En el panel: **Workers & Pages → Create → Create Worker**. Ponle un nombre (por ejemplo, `mediaine`) y pulsa **Deploy**.
3. Genera el archivo único con `python worker/build_unico.py` (crea `worker/dist/worker-unico.js`, que no se versiona; reúne `series.js` y `mediaine-proxy.js` sin `import`). En Cloudflare pulsa **Edit code**, selecciona todo el contenido del editor, pégalo en su lugar y pulsa **Deploy**. Si solo dispones del navegador, abre `worker/series.js` y `worker/mediaine-proxy.js` en GitHub (botón *Raw*), copia primero `series.js` sin la palabra `export` y a continuación `mediaine-proxy.js` sin la línea `import`.
4. Comprueba que `ALLOWED_ORIGINS` contiene la dirección exacta de tu página (`https://majesus.github.io`, sin barra final ni ruta) y pulsa **Deploy**.
5. Copia la dirección pública del Worker, del tipo `https://mediaine.<tu-usuario>.workers.dev`. No es una clave: es la dirección que la página usará.
6. En GitHub: **Settings → Secrets and variables → Actions → pestaña Variables → New repository variable**. Nombre `MEDIAINE_PROXY_URL`, valor la dirección del paso 5. (Es una variable, no un secreto, porque la dirección acabará en el código público de la página.)
7. En GitHub: **Actions → «Publicar demo webR» → Run workflow**. Al terminar, abre <https://majesus.github.io/mediaINE/>: la nota bajo el formulario indicará que los datos llegan del INE a través de un intermediario propio y desaparecerán las marcas «sin copia».

**Para desactivarlo:** borra la variable `MEDIAINE_PROXY_URL` y vuelve a ejecutar el flujo, o añade `?copias` a la dirección de la demo para usar solo las copias fechadas sin cambiar nada.

**Para comprobar el Worker** (sustituye la dirección): en una terminal,
`curl -H "Origin: https://majesus.github.io" "https://mediaine.<tu-usuario>.workers.dev/DATOS_SERIE/IPC290750?nult=4"` debe devolver JSON del INE; sin la cabecera `Origin` o con otra, responde 403.

## Mantenimiento

- Si se amplía el catálogo, regenera la lista con `python worker/build_series.py` y vuelve a pegar `series.js` en Cloudflare. Hasta que se haga, la demo webR rechaza las series nuevas (por ejemplo, las de parados y activos de la EPA, incorporadas el 16 de diciembre de 2026).
- Pruebas (sin red): `node tests/test_worker.mjs` (comprueba además que `series.js` coincide con `catalog.json`).
- Privacidad: los datos pasan por Cloudflare, que puede registrar datos técnicos de conexión según su política. El aviso legal de la demo lo indica cuando el intermediario está activo.

## Cómo se desplegó y qué se verificó (14 de diciembre de 2026)

- Worker `mediaine` en la cuenta de Cloudflare del autor; dirección pública `https://mediaine.gmajesus.workers.dev`, guardada en la variable de Actions `MEDIAINE_PROXY_URL` (variable, no secreto). El flujo «Publicar demo webR» la incorpora al construir la demo.
- Comprobación realizada con `curl.exe -i -H "Origin: https://majesus.github.io" "https://mediaine.gmajesus.workers.dev/DATOS_SERIE/IPC290750?nult=4"`: respuesta 200 con las cuatro últimas observaciones del INE (la última, noviembre de 2026, 4,1 de avance) y `Access-Control-Allow-Origin: https://majesus.github.io`.
- El editor web de Cloudflare no permite editar durante la vista previa de creación: hay que pulsar **Deploy** primero y después **Edit code**. En el móvil no deja pegar; usa un ordenador.
- Incidencia: una versión inicial respondió 502 «No se pudo consultar el INE.» con `redirect: "error"`. La versión actual (`redirect: "manual"`, con `detalle` en los 502) devolvió 200 a la primera. La causa no se identificó con certeza y pudo ser intermitente; el campo `detalle` existe para diagnosticarla si reaparece.

## Si algo falla

- **403 «Origen no autorizado»**: la petición no lleva `Origin` o no coincide con `ALLOWED_ORIGINS`. Es lo esperado fuera de la demo.
- **400**: serie fuera del catálogo o `nult` distinto de 4, 8, 12 o 24. Si se amplió el catálogo, regenera `series.js` y vuelve a desplegar.
- **502 con `detalle`**: `"<estado> -> <Location>"` indica una redirección del INE; `"<estado> <tipo>"`, una respuesta no JSON o con error; `"<Nombre>: <mensaje>"`, un fallo de red o un tiempo de espera de 9 s. Repite la petición y, si persiste, consulta <https://www.ine.es> por posibles incidencias del servicio.
- **La demo muestra «sin copia» o «No se pudo consultar el INE»**: recarga forzada (Ctrl+F5); comprueba que `MEDIAINE_PROXY_URL` existe y que el flujo se ejecutó después; verifica el Worker con el `curl` anterior.
- Cualquier cambio de `mediaine-proxy.js` o `series.js` exige volver a pegar el archivo único en Cloudflare y pulsar **Deploy**: el repositorio no despliega el Worker por sí solo.
