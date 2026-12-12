"""Paridad entre el servidor de referencia (server.py) y el paquete de R (r/).

Ejecuta con Rscript el código de r/R sobre los mismos datos y compara la salida
con transform() y app() de Python. Se omite si R no está instalado.
"""
import copy
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import URLError

from server import API, PRESETS, SERIES, app, transform

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOTS = json.loads((ROOT / "snapshots.json").read_text(encoding="utf-8"))

R_SCRIPT = r"""
args <- commandArgs(TRUE)
env <- new.env()
for (f in sort(list.files(file.path(args[1], "R"), full.names = TRUE))) sys.source(f, env)
options(mediaINE.home = file.path(args[1], "inst"),
        mediaINE.fetch = function(url) env$network_error("sin red"))
cases <- env$json_parse(readBin(args[2], "raw", file.info(args[2])$size))
out <- lapply(cases$transform, function(case) {
  hit <- env$series_index()[[case$code]]
  tryCatch(list(ok = env$transform_series(case$raw, hit$entry, hit$spec, case$limit, "url", "utc")),
           error = function(e) list(error = class(e)[1]))
})
api <- lapply(cases$api, function(q) {
  res <- env$api_handle(q$method, q$path, q$query)
  body <- rawToChar(res$body); Encoding(body) <- "UTF-8"
  list(status = res$status, type = res$type, cache = res$cache,
       body = if (identical(res$type, "application/json")) env$json_parse(body) else NULL)
})
writeBin(charToRaw(enc2utf8(env$json_write(list(transform = out, api = api)))), args[3])
"""


def raw_from_snapshot(code):
    spec, rows = SERIES[code][1], []
    for p in SNAPSHOTS[code]["points"]:
        year, _, rest = p["period"].partition("-")
        period = 28 if not rest else (18 + int(rest[1:]) if rest.startswith("T") else int(rest))
        rows.append({"Anyo": int(year), "FK_Periodo": period, "Valor": p["value"], "Secreto": False,
                     "FK_TipoDato": p["status_code"]})
    return {"COD": code, "Nombre": spec["name"] + " ", "FK_Unidad": spec["unit_id"], "FK_Escala": spec["scale_id"], "Data": rows}


def edge_cases():
    base = raw_from_snapshot("IPC290750")
    out = []
    def alt(**changes):
        raw = copy.deepcopy(base)
        for k, v in changes.items():
            raw[k] = v
        return raw
    rows = base["Data"]
    out.append(("IPC290750", alt(Data=[{**rows[0], "Secreto": True}, {**rows[1], "Valor": None},
                                      {**rows[2], "Valor": 0}, {**rows[3], "FK_TipoDato": 9},
                                      {**rows[4], "FK_TipoDato": None}, {**rows[5], "Valor": -0.25}]), 8))
    out.append(("IPC290750", alt(Data=[rows[0], rows[0]]), 4))
    for field, value in (("COD", "IPC1"), ("Nombre", "Otra"), ("FK_Unidad", "135"), ("FK_Escala", 2), ("Data", {})):
        out.append(("IPC290750", alt(**{field: value}), 4))
    out.append(("IPC290750", alt(Data=[{**rows[0], "Secreto": "no"}]), 4))
    out.append(("IPC290750", alt(Data=[{**rows[0], "FK_Periodo": 28}]), 4))
    out.append(("IPC290750", alt(Data=[{**rows[0], "Anyo": 1800}]), 4))
    out.append(("IPC290750", alt(Data=[{**rows[0], "Anyo": 2026.0}]), 4))
    pop = raw_from_snapshot("ECP320")
    out.append(("ECP320", {**pop, "Data": [{**pop["Data"][0], "Valor": 10.5}]}, 4))
    paro = raw_from_snapshot("EPA667825")
    out.append(("EPA667825", {**paro, "Data": [{**paro["Data"][0], "Valor": 100.5}]}, 4))
    return out


def py_transform(code, raw, limit):
    entry, spec = SERIES[code]
    try:
        return {"ok": transform(copy.deepcopy(raw), entry, spec, limit, "url", "utc")}
    except (ValueError, KeyError, TypeError):
        return {"error": "mediaINE_validation_error"}


def py_api(method, path, query):
    statuses = []
    attrs = {"PATH_INFO": path, "QUERY_STRING": query, "REQUEST_METHOD": method}
    with patch("server.ine_fetch", side_effect=URLError("sin red")):
        body = b"".join(app(attrs, lambda status, headers: statuses.append((status, dict(headers)))))
    status, headers = statuses[0]
    ctype = headers["Content-Type"].split(";")[0]
    return {"status": int(status.split()[0]), "type": ctype, "cache": headers["Cache-Control"],
            "body": json.loads(body) if ctype == "application/json" and body else None}


def normalise(obj):
    """Python serializa 2.0 y R 2.0 igual; JSON no distingue 2 de 2.0 para la interfaz."""
    return json.loads(json.dumps(obj), parse_float=float, parse_int=float)


@unittest.skipUnless(shutil.which("Rscript"), "R no está instalado")
class RParity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.transform_cases = [(code, raw_from_snapshot(code), n) for code in SNAPSHOTS for n in (4, 8, 12, 24)]
        cls.transform_cases += edge_cases()
        cls.api_cases = [("GET", "/api/guided", ""), ("GET", "/api/catalog", ""), ("POST", "/", ""),
                         ("GET", "/nada", ""), ("GET", "/api/series", "code=IPC290750&n=4")]
        cls.api_cases += [("GET", "/api/series", q) for q in
                          ["", "code=EPA000&n=4", "code=IPC290750&n=999999", "code=IPC290750&n=4&n=8",
                           "code=https%3A%2F%2Fexample.invalid%2F&n=4", "code=&n=4", "n=4", "code=IPC290750&n=4&x=1"]]
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / "cases.json").write_text(json.dumps({
                "transform": [{"code": c, "raw": r, "limit": n} for c, r, n in cls.transform_cases],
                "api": [{"method": m, "path": p, "query": q} for m, p, q in cls.api_cases]}, ensure_ascii=False), encoding="utf-8")
            (tmp / "run.R").write_text(R_SCRIPT, encoding="utf-8")
            subprocess.run(["Rscript", str(tmp / "run.R"), str(ROOT / "r"), str(tmp / "cases.json"), str(tmp / "out.json")],
                           check=True, env={"LANG": "C.UTF-8", "PATH": "/usr/bin:/bin:/usr/local/bin"})
            cls.r = json.loads((tmp / "out.json").read_text(encoding="utf-8"))

    def test_transform_matches_python(self):
        self.assertEqual(len(self.r["transform"]), len(self.transform_cases))
        for (code, raw, n), got in zip(self.transform_cases, self.r["transform"]):
            with self.subTest(code=code, n=n):
                self.assertEqual(normalise(got), normalise(py_transform(code, raw, n)))

    def test_api_matches_python(self):
        for (method, path, query), got in zip(self.api_cases, self.r["api"]):
            with self.subTest(path=path, query=query, method=method):
                self.assertEqual(normalise(got), normalise(py_api(method, path, query)))

    def test_snapshots_reproduced_from_raw(self):
        for (code, raw, n), got in zip(self.transform_cases, self.r["transform"]):
            if n == 24 and code in SNAPSHOTS:
                ref = {k: v for k, v in SNAPSHOTS[code].items() if k not in {"api_url", "extracted_at"}}
                mine = {k: v for k, v in got["ok"].items() if k not in {"api_url", "extracted_at"}}
                self.assertEqual(normalise(mine), normalise(ref))


if __name__ == "__main__":
    unittest.main()
