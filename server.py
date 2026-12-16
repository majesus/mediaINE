"""mediaINE: sitio y API de mismo origen, sin dependencias externas de Python."""
import json
import math
import os
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from socketserver import ThreadingMixIn
from urllib.error import URLError
from urllib.parse import parse_qs
from urllib.request import HTTPRedirectHandler, Request, build_opener
from wsgiref.simple_server import WSGIServer, make_server

ROOT = Path(__file__).resolve().parent
CATALOG = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
SERIES = {s["code"]: (entry, s) for entry in CATALOG for s in entry["series"]}
FILES = {"/": ("index.html", "text/html"), "/styles.css": ("styles.css", "text/css"),
         "/app.js": ("app.js", "text/javascript"), "/chart.js": ("chart.js", "text/javascript"), "/analysis.js": ("analysis.js", "text/javascript"), "/labels.js": ("labels.js", "text/javascript"), "/compare.js": ("compare.js", "text/javascript"), "/legal.js": ("legal.js", "text/javascript"), "/mobile.js": ("mobile.js", "text/javascript"), "/mobile.css": ("mobile.css", "text/css"),
         "/favicon.svg": ("favicon.svg", "image/svg+xml")}
FONTS = {f"/fonts/{p.name}": p for p in (ROOT / "web" / "fonts").glob("*.woff2")}
PRESETS = json.loads((ROOT / "presets.json").read_text(encoding="utf-8"))
LIMITS = ("4", "8", "12", "24")
API = "https://servicios.ine.es/wstempus/js/es/DATOS_SERIE/"
CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def ine_fetch(url):
    req = Request(url, headers={"Accept": "application/json", "User-Agent": "mediaINE/0.1"})
    with build_opener(NoRedirect()).open(req, timeout=9) as res:
        if res.headers.get_content_type() != "application/json":
            raise ValueError("El INE no devolvió JSON")
        raw = res.read(1024 * 1024 + 1)
        if len(raw) > 1024 * 1024:
            raise ValueError("Respuesta demasiado grande")
        return json.loads(raw)


def period(freq, year, code):
    if type(year) is not int or not 1900 <= year <= 2200 or type(code) is not int:
        raise ValueError("Periodo no reconocido")
    if freq == "anual" and code == 28:
        return str(year), year
    if freq == "trimestral" and 19 <= code <= 22:
        return f"{year}-T{code-18}", year * 4 + code - 19
    if freq == "mensual" and 1 <= code <= 12:
        return f"{year}-{code:02d}", year * 12 + code - 1
    raise ValueError("Periodicidad distinta de la documentada")


def transform(raw, entry, spec, limit, url, extracted_at):
    if not isinstance(raw, dict) or (
        raw.get("COD") != spec["code"]
        or str(raw.get("Nombre", "")).strip() != spec["name"]
        or raw.get("FK_Unidad") != spec["unit_id"]
        or raw.get("FK_Escala") != spec["scale_id"]
        or not isinstance(raw.get("Data"), list)
    ):
        raise ValueError("Ha cambiado la identidad o la unidad de la serie")
    groups = defaultdict(list)
    for row in raw["Data"]:
        label, order = period(entry["frequency"], row["Anyo"], row["FK_Periodo"])
        groups[order].append((label, row))
    if any(len(rows) != 1 for rows in groups.values()):
        raise ValueError("Periodo duplicado en origen")
    points = []
    for order in sorted(groups)[-limit:]:
        label, row = groups[order][0]
        value, flag, secret = row.get("Valor"), row.get("FK_TipoDato"), row.get("Secreto")
        if type(secret) is not bool:
            raise ValueError("Indicador de secreto no reconocido")
        if secret:
            value, status = None, "Secreto estadístico"
        elif type(value) not in (int, float) or not math.isfinite(value):
            value, status = None, "Sin dato"
        else:
            if entry["unit"] == "personas" and (value < 0 or value != int(value)):
                raise ValueError("Recuento de personas no válido")
            if entry["unit"] == "miles de personas" and value < 0:
                raise ValueError("Cifra de personas no válida")
            if entry["id"] == "paro" and not 0 <= value <= 100:
                raise ValueError("Tasa de paro fuera del intervalo 0–100")
            status = {1: "Definitivo", 2: "Provisional", 3: "Avance"}.get(flag, "Estado no reconocido")
        points.append({"period": label, "order": order, "value": value, "status": status, "status_code": flag})
    return {"series": spec["code"], "official_series_name": spec["name"], "indicator": entry["indicator"],
            "territory": spec["territory"], "category": spec["category"], "frequency": entry["frequency"],
            "unit": entry["unit"], "table": entry["table"], "table_title": entry["table_title"],
            "table_url": f"https://www.ine.es/jaxiT3/Tabla.htm?t={entry['table']}",
            "series_url": f"https://www.ine.es/consul/serie.do?s={spec['code']}",
            "api_url": url, "extracted_at": extracted_at, "requested_periods": limit, "points": points}


def app(environ, start_response):
    def send(status, mime, body, cache="no-store"):
        ctype = mime if mime.startswith("font/") else mime + "; charset=utf-8"
        headers = [("Content-Type", ctype), ("Content-Length", str(len(body))),
                   ("Content-Security-Policy", CSP), ("X-Content-Type-Options", "nosniff"),
                   ("Referrer-Policy", "no-referrer"), ("Cache-Control", cache)]
        start_response(status, headers)
        return [body if environ["REQUEST_METHOD"] != "HEAD" else b""]

    def reply(status, obj):
        return send(status, "application/json", json.dumps(obj, ensure_ascii=False, allow_nan=False).encode("utf-8"))

    method, path = environ["REQUEST_METHOD"], environ["PATH_INFO"]
    if method not in ("GET", "HEAD"):
        return reply("405 Method Not Allowed", {"error": "Método no admitido."})
    if path in FILES:
        name, mime = FILES[path]
        return send("200 OK", mime, (ROOT / "web" / name).read_bytes())
    if path in FONTS:
        return send("200 OK", "font/woff2", FONTS[path].read_bytes(), "public, max-age=604800")
    if path == "/api/catalog":
        return reply("200 OK", CATALOG)
    if path == "/api/guided":
        try:
            snapshots = json.loads((ROOT / "snapshots.json").read_text(encoding="utf-8"))
            if not isinstance(snapshots, dict):
                raise ValueError("Formato no válido")
        except (OSError, ValueError):
            snapshots = {}
        return reply("200 OK", {"catalog": CATALOG, "presets": PRESETS, "snapshots": snapshots})
    if path != "/api/series":
        return reply("404 Not Found", {"error": "Ruta no disponible."})
    try:
        query = parse_qs(environ["QUERY_STRING"], strict_parsing=True, keep_blank_values=True, max_num_fields=2)
        code, count = query["code"], query["n"]
        if len(code) != 1 or len(count) != 1 or count[0] not in LIMITS or not re.fullmatch(r"[A-Z]+[0-9]+", code[0]):
            raise ValueError()
        entry, spec = SERIES[code[0]]
    except (ValueError, KeyError):
        return reply("400 Bad Request", {"error": "Elige una serie y un periodo del catálogo."})
    url = f"{API}{spec['code']}?nult={count[0]}"
    try:
        raw = ine_fetch(url)
        result = transform(raw, entry, spec, int(count[0]), url, datetime.now(timezone.utc).isoformat(timespec="seconds"))
    except (URLError, OSError):
        return reply("502 Bad Gateway", {"error": "No se pudo consultar el INE. Reinténtalo o abre la tabla oficial."})
    except (ValueError, KeyError, TypeError, OverflowError):
        return reply("502 Bad Gateway", {"error": "La respuesta del INE no se pudo validar. No se muestran datos."})
    return reply("200 OK", result)


class ThreadedServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True


if __name__ == "__main__":
    host, port = os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", "8000"))
    with make_server(host, port, app, server_class=ThreadedServer) as server:
        print(f"mediaINE: http://{host}:{port}", flush=True)
        server.serve_forever()
