# Informe de auditoría de mediaINE

Alcance: `server.py`, `catalog.json`, `presets.json`, `snapshots.json`, `web/*`, pruebas y README. No se pudo consultar `servicios.ine.es` desde el entorno de auditoría (host bloqueado), por lo que la verificación contra el INE en directo queda pendiente (véase «Pendiente»).

## Verificaciones realizadas (sin hallazgos)
- Las 134 series del catálogo: sin códigos duplicados, 20 territorios × 3 categorías en población y paro, 14 series de IPC; el nombre oficial de cada serie es coherente con su territorio y categoría.
- Las 12 copias locales: Total = Hombres + Mujeres en población (49.698.699 = 24.406.710 + 25.291.989); la tasa de paro de ambos sexos queda entre la de hombres y la de mujeres.
- Fórmulas de `analysis.js`: variación absoluta y relativa (referencia > 0), diferencia en puntos porcentuales, brecha mujeres − hombres y su cambio, retardos (4 trimestres, 1 año, 1 mes) y cambio de año. Sin errores.
- Spline de Hermite monótono: conserva observaciones, monotonía y huecos; el eje se identifica como recortado cuando no parte de cero.
- Servidor: lista blanca de series, validación de identidad/unidad/escala, rechazo de duplicados y rangos, límites de tamaño y sin redirecciones.

## Hallazgos y correcciones
| Severidad | Hallazgo | Estado |
| --- | --- | --- |
| Media | Etiqueta del grupo 13 del IPC abreviada como «Cuidado personal y otros bienes y servicios»: omitía «protección social», componente oficial del grupo. | Corregido: denominación oficial completa. |
| Baja | Texto del resumen del IPC: «sigue por encima del de hace un año» presupone que ya lo estaba el mes anterior. | Corregido: «está por encima…». |
| Baja | README: «nueve copias parciales», pero `snapshots.json` contiene doce (nueve ejemplos y tres comparadores por sexo). | Corregido. |
| Baja | Filas de tabla con borde grueso bajo las celdas de periodo (el estilo de cabecera de columna se aplicaba también a las cabeceras de fila). | Corregido. |
| Baja | Petición 404 a `/favicon.ico` en cada carga. | Corregido: favicon SVG propio. |

## Mejoras de UI/UX (estética de mediaESS; mediaESS no se ha modificado)
- Tipografía Inter y Bebas Neue, alojadas en local (licencia OFL incluida; CSP ampliada solo con `font-src 'self'`, sin servicios de terceros).
- Titular con variación respecto al periodo de referencia (población y paro).
- Estado no definitivo visible en la tabla (`○ Provisional`, `○ Avance`), coherente con el gráfico.
- Bloque «Cita sugerida» con botón de copia: fuente, tabla, fecha de extracción y elaboración.
- Filas alternas, pie con aviso de independencia respecto al INE y hoja de estilos de impresión.

## Segunda ronda
- Etiquetas de territorio habituales en la interfaz («La Rioja», «Illes Balears», «Comunidad de Madrid»…); el CSV y el JSON conservan el nombre oficial del INE.
- Periodos legibles en tablas, gráfico y análisis («4.º trim. 2026», «nov. 2026»); los datos exportados conservan el código oficial.
- Mensaje específico cuando solo el índice general del IPC tiene dato de avance para el último mes.

## Nuevos análisis descriptivos (tercera ronda)
- Extremos del intervalo mostrado (paro e IPC) y posición del último dato; limitado a la ventana, con aviso expreso de que no es un récord histórico.
- Crecimiento medio anual equivalente de la población (mínimo un año de intervalo).
- Comparación territorial en directo (paro: diferencia en pp con España y posición; población: peso sobre España y posición). Sin posición si falta algún territorio.
- Variación mensual del IPC como catálogo independiente (14 series). Los 14 códigos se verificaron uno a uno contra la respuesta real del INE para la tabla 76125 (nombre oficial, unidad 135, escala 1).
- Aviso permanente de error de muestreo en los análisis de la EPA.
- Pruebas: `tests/test_compare.cjs`, ampliación de `tests/test_analysis.cjs` y `tests/smoke_compare.py`.

## Pendiente
1. Contrastada con el INE una muestra nacional (población, paro, IPC general); falta una serie regional.
