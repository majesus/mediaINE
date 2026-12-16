"""Lee del INE el nombre oficial de cada serie de parados y activos del catálogo (consulta por serie).

Uso (en un ordenador con acceso a servicios.ine.es):
    python tools/sincronizar_nombres.py                       # consulta DATOS_SERIE y guarda nombres_series.json
    python tools/sincronizar_nombres.py --aplicar nombres_series.json   # actualiza los nombres en catalog.json

Motivo: la API Tempus rotula una misma serie de forma distinta en la consulta por tabla y en la consulta por
serie, y la aplicación valida la identidad con la segunda. Aquí no se supone ningún nombre: solo se aceptan
los que devuelve el INE para el mismo código, con la misma unidad y escala que declara el catálogo.
"""
import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

API = "https://servicios.ine.es/wstempus/js/es/DATOS_SERIE/{}?nult=1"
ROOT = Path(__file__).resolve().parents[1]
ENTRIES = ("paro-parados", "paro-activos")


def fetch(url):
    req = Request(url, headers={"Accept": "application/json", "User-Agent": "mediaINE-tools/0.1"})
    with urlopen(req, timeout=30) as res:
        return json.load(res)


def collect(catalog, get=fetch):
    """Consulta cada serie de los indicadores indicados y devuelve {código: nombre, unidad, escala} o un error."""
    specs = [s for e in catalog if e["id"] in ENTRIES for s in e["series"]]

    def one(spec):
        try:
            raw = get(API.format(spec["code"]))
            if raw.get("COD") != spec["code"]:
                return spec["code"], {"error": f"código devuelto distinto: {raw.get('COD')}"}
            return spec["code"], {"nombre": str(raw.get("Nombre", "")).strip(), "unit_id": raw.get("FK_Unidad"),
                                  "scale_id": raw.get("FK_Escala")}
        except Exception as error:  # se informa y no se supone nada
            return spec["code"], {"error": str(error)}

    with ThreadPoolExecutor(max_workers=4) as pool:
        return dict(pool.map(one, specs))


def apply(catalog, names):
    """Actualiza `name` en las series de los indicadores; rechaza cualquier discrepancia de unidad o escala."""
    changed = 0
    for entry in catalog:
        if entry["id"] not in ENTRIES:
            continue
        for spec in entry["series"]:
            info = names.get(spec["code"])
            if not info or "error" in info or not info.get("nombre"):
                raise SystemExit(f"Falta el nombre oficial de {spec['code']}: {info and info.get('error')}")
            if (info["unit_id"], info["scale_id"]) != (spec["unit_id"], spec["scale_id"]):
                raise SystemExit(f"{spec['code']}: unidad o escala distintas de las del catálogo")
            changed += spec["name"] != info["nombre"]
            spec["name"] = info["nombre"]
    return changed


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--aplicar", help="fichero generado por una ejecución anterior")
    parser.add_argument("--salida", default="nombres_series.json")
    args = parser.parse_args(argv)
    path = ROOT / "catalog.json"
    catalog = json.loads(path.read_text(encoding="utf-8"))
    if args.aplicar:
        names = json.loads(Path(args.aplicar).read_text(encoding="utf-8"))
        changed = apply(catalog, names)
        path.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{changed} nombres actualizados en catalog.json")
        return 0
    names = collect(catalog)
    Path(args.salida).write_text(json.dumps(names, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    errors = [c for c, v in names.items() if "error" in v]
    print(f"{len(names)} series consultadas, {len(errors)} con error. Informe en {args.salida}. Envíelo.")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
