"""Genera worker/dist/worker-unico.js: series.js + mediaine-proxy.js en un solo archivo.

El editor web de Cloudflare admite un único archivo sin `import`. Uso: python worker/build_unico.py
(El directorio dist/ no se versiona; el archivo se pega en Cloudflare > Edit code.)
"""
import pathlib
import re

aqui = pathlib.Path(__file__).resolve().parent
series = (aqui / "series.js").read_text(encoding="utf-8")
series = re.sub(r"^export\s+", "", series, flags=re.M)
proxy = (aqui / "mediaine-proxy.js").read_text(encoding="utf-8")
proxy = re.sub(r'^import \{ SERIES \} from "\./series\.js";\n', "", proxy, flags=re.M)
destino = aqui / "dist"
destino.mkdir(exist_ok=True)
(destino / "worker-unico.js").write_text(series + "\n" + proxy, encoding="utf-8")
print(f"Escrito {destino / 'worker-unico.js'}")
