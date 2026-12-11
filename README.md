# mediaINE

Consola independiente para explorar estadísticas oficiales de España. La consulta guiada funciona en el navegador, sin clave ni IA. Adaptación visual de mediaESS; no depende de mediaESS ni de PenalLab.

## Qué se puede consultar

| Consulta | Territorio | Periodicidad | Tabla |
| --- | --- | --- | --- |
| Población residente al inicio del trimestre, total y por sexo | España | Trimestral, personas | [ECP 59238](https://www.ine.es/jaxiT3/Tabla.htm?t=59238) |
| Tasa de paro, para todas las edades y por sexo | España, 17 comunidades autónomas, Ceuta y Melilla | Media anual, % de población activa | [EPA 72988](https://www.ine.es/jaxiT3/Tabla.htm?t=72988) |
| IPC, variación respecto al mismo mes del año anterior, índice general y grupo de alimentos y bebidas no alcohólicas | España | Mensual, % | [IPC 76125](https://www.ine.es/jaxiT3/Tabla.htm?t=76125) |

El buscador filtra estas tres consultas y sus 65 series verificadas por código, no todo INEbase. Elige territorio, categoría y hasta 24 periodos publicados. No se inventan periodos, no se reagrupan datos, no se interpolan huecos y no se realizan contrastes de hipótesis. Las tablas de detalle, el gráfico y las exportaciones utilizan el mismo resultado. El CSV usa UTF-8 con BOM, punto y coma y coma decimal; el JSON conserva los números y la ficha de procedencia. Un cero publicado es distinto de un dato ausente. La consulta consigna los datos actuales disponibles en origen, no una copia histórica, y conserva la fecha de extracción UTC y el enlace reproducible.

## Usar mediaINE en Windows

1. Instala [Python 3.11 o posterior](https://www.python.org/downloads/windows/) si todavía no lo tienes.
2. En esta página de GitHub, pulsa **Code → Download ZIP** y **descomprime todo el ZIP**. Como el repositorio es privado, para descargarlo necesitas acceso a GitHub.
3. En la carpeta descomprimida, haz doble clic en **`Iniciar-mediaINE.bat`**. Se abrirá el navegador con la consola. Si no se abre, copia la dirección que aparece en la ventana (normalmente [http://127.0.0.1:8000](http://127.0.0.1:8000)).
4. Deja abierta esa ventana mientras usas mediaINE. Para terminar, ciérrala o pulsa **Ctrl+C**.

**No necesitas terminal, Docker, cuenta del INE ni clave para consultar.** Sí necesitas conexión a Internet para descargar los datos vigentes del INE. La dirección local solo funciona en el ordenador que ejecuta la aplicación; no la abras desde el móvil esperando ver la misma sesión.

**Mac, Linux o arranque manual:** en la carpeta del proyecto, ejecuta `python3 iniciar_local.py` (en Windows, `py -3 iniciar_local.py`). Si el puerto 8000 está ocupado, el arranque local elige otro libre y muestra la dirección correcta. Abrir `web/index.html` con doble clic no basta: falta el proceso que consulta al INE.

## Alojar mediaINE para abrirlo desde el móvil

La aplicación no está publicada. Una vez alojada, quien tenga acceso solo necesita abrir su URL en el navegador; no tiene que instalar Python. El código puede seguir en un repositorio privado. **La privacidad de la web depende del control de acceso del alojamiento**, no del repositorio.

| Si dispones de… | Cómo usarlo |
| --- | --- |
| **Nginx y un proceso Python** | Nginx atiende HTTPS y reenvía las peticiones a la aplicación. Nginx no ejecuta Python. |
| **Docker** | El contenedor incluido permite verificar la aplicación localmente y preparar el alojamiento. Para un servicio estable, usa un servidor WSGI de producción. |
| **Solo PHP** | Esta versión no puede ejecutarse tal cual: necesita un proceso Python o un contenedor. |
| **Solo GitHub Pages** | Puede servir HTML, CSS y JavaScript, pero no la API Python. Una versión adaptada a datos descargados periódicamente con Actions sería viable sin consultas en directo; no está incluida. |

<details>
<summary>Configuración para el equipo técnico</summary>

**Nginx + Python (Linux):** ejecuta `server:app` con un servidor WSGI de producción. Por ejemplo, con [Gunicorn](https://docs.gunicorn.org/en/stable/run.html) ya instalado, desde la raíz del proyecto:

```bash
gunicorn --bind 127.0.0.1:8000 server:app
```

Mantenlo como servicio del sistema y configura Nginx en el bloque HTTPS del dominio. Si mediaINE va bajo `/mediaINE/`, el [`proxy_pass` de Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass) con barra final retira ese prefijo antes de enviar la petición:

```nginx
location = /mediaINE {
    return 308 /mediaINE/;
}
location /mediaINE/ {
    proxy_set_header Host $host;
    proxy_pass http://127.0.0.1:8000/;
}
```

Para servir en la raíz de un dominio propio, usa `location /`. Configura autenticación en el proxy o en el alojamiento si la web debe seguir siendo privada. El acceso a INE solo exige salida HTTPS a `servicios.ine.es`.

**Prueba con Docker:** `docker build -t mediaine .`, después `docker run --rm -p 127.0.0.1:8000:8000 mediaine`. Abre [http://127.0.0.1:8000](http://127.0.0.1:8000). El contenedor de este repositorio usa el servidor de desarrollo; para producción, ejecuta `server:app` con WSGI de producción y HTTPS.

**Por qué hay un servidor:** en las pruebas, el INE atendió la consulta pública, pero no devolvió el permiso de origen cruzado que el navegador necesita para leerla desde otro dominio (CORS). La interfaz de mediaINE consulta su propia ruta `api/`; el servidor solo pide [series oficiales](https://www.ine.es/dyngs/DAB/es/index.htm?cid=1100) que figuran en el catálogo, con límites definidos. No admite URLs arbitrarias, no guarda claves ni usa servicios de terceros.

</details>

## Protocolo para ampliar el catálogo

1. Confirma la tabla vigente, operación, universo, referencia geográfica, periodo, unidad y posibles notas de revisión en INEbase.
2. Cruza el código de la serie en `DATOS_TABLA/<tabla>` con `DATOS_SERIE/<código>`. Introduce nombre literal, código de unidad y escala en `catalog.json`; solo añade cruces observados.
3. Comprueba periodos, marcadores de secreto/ausencia y que la vista no convierta tasas en recuentos. El servidor rechaza cambios de nombre, unidad, escala o duplicados; investiga antes de actualizar la ficha.
4. Prueba las tres rutas (tabla, gráfico y exportación) con valores recién obtenidos, y separa incidencias de la fuente de incidencias del código. Ejecuta `python -m unittest discover -s tests -v` y `node --check web/app.js`; conserva observaciones de contraste con fecha, serie y enlace.

## Asistentes opcionales

No se incluyen Ollama, un modelo de pago ni el MCP oficial en esta primera versión. La aplicación consulta la API pública directamente desde su propio servidor. Un asistente futuro podría proponer filtros sin calcular los datos. Si se incorpora una clave aportada por la persona usuaria, se mantendrá solo en memoria de su pestaña y solo se enviará directamente a un proveedor que permita ese acceso web. Nunca llegará al servidor de mediaINE.

El código reutiliza patrones de estilo de [mediaESS](https://github.com/majesus/mediaESS) bajo MIT. Los datos se consultan en el INE; no se redistribuye una copia de sus series en este repositorio.
