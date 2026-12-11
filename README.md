# mediaINE

Consola independiente para explorar estadísticas oficiales del Instituto Nacional de Estadística, con una interfaz inspirada en mediaESS y sin instalación, terminal ni clave para las consultas guiadas.

**Estado:** repositorio inicial. La aplicación todavía no está publicada.

## Primera versión

1. Elegir una consulta guiada o localizar una tabla. Los primeros temas serán población, empleo e IPC.
2. Confirmar el indicador, territorio, periodo, unidad y categorías antes de mostrar resultados.
3. Ver la serie y descargar CSV con enlace a la tabla oficial y fecha de extracción.

## Criterios de datos

- Consultar la [API JSON oficial del INE](https://www.ine.es/dyngs/DAB/index.htm?cid=1100) y contrastar el catálogo con las tablas originales.
- Distinguir municipio, provincia y comunidad autónoma. Conservar unidades, periodicidad y notas de revisión. Un dato no disponible no es cero.
- Ofrecer solo cruces publicados; nunca deducir una celda conjunta a partir de totales marginales.
- Mantener mediaINE separado de mediaESS y PenalLab. Si se reutiliza código de mediaESS, conservar su aviso de licencia MIT.

## Asistente opcional

Las consultas guiadas no requieren IA. Un asistente futuro podrá interpretar preguntas con Ollama o, cuando el proveedor permita llamadas directas desde el navegador, con una clave aportada por la propia persona y mantenida solo en memoria de la pestaña. El asistente propone filtros; el INE suministra los datos. No se envían claves al servidor de mediaINE.

[MCP oficial del INE](https://github.com/es-ine/mcp).
