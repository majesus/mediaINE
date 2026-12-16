"""Incorpora al catálogo las series de parados y activos de la EPA que validan frente a la tasa de paro.

Uso: python tools/incorporar_epa.py descubrimiento_epa.json

Lee el informe de `tools/descubrir_epa.py` y añade a `catalog.json` dos indicadores («paro-parados» y
«paro-activos») con las series que cumplen todas estas condiciones: tasa del catálogo emparejada,
tasa ≈ 100 × parados / activos en todos los periodos comunes (sin discrepancias) y unidad y escala
documentadas en el informe. Es idempotente: sustituye las entradas anteriores y no inventa códigos.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MEASURES = [
    {"id": "paro", "label": "Tasa de paro (%)"},
    {"id": "paro-parados", "label": "Personas paradas"},
    {"id": "paro-activos", "label": "Población activa"},
]
COMMON = {"theme": "Empleo", "frequency": "anual", "unit": "miles de personas", "measures": MEASURES}
ENTRIES = {
    "paro-parados": {
        "id": "paro-parados", "table": 66053, "group": "Empleo · personas paradas (miles)",
        "question": "¿Cuántas personas están paradas?", "indicator": "Personas paradas (EPA, media anual)",
        "note": "Número de personas de 16 o más años sin trabajo, disponibles para trabajar y que lo buscan, en miles de personas. Media anual de una encuesta: no son los últimos datos trimestrales. No se hacen contrastes de significación.",
        "basis": "Parados de 16 o más años (EPA), en miles de personas; media anual. Con los activos da la tasa de paro.",
        "table_title": "Parados por grupo de edad, sexo y comunidad autónoma. Valores absolutos",
        "name_key": "nombre_parados", "code_key": "parados", "unit_key": "unidad_id_parados", "scale_key": "escala_parados"},
    "paro-activos": {
        "id": "paro-activos", "table": 66021, "group": "Empleo · población activa (miles)",
        "question": "¿Cuántas personas forman la población activa?", "indicator": "Población activa (EPA, media anual)",
        "note": "Número de personas de 16 o más años que trabajan o buscan empleo (ocupados más parados), en miles de personas. Media anual de una encuesta: no son los últimos datos trimestrales. No se hacen contrastes de significación.",
        "basis": "Activos de 16 o más años (ocupados + parados, EPA), en miles de personas; media anual. Denominador de la tasa de paro.",
        "table_title": "Activos por grupo de edad, sexo y comunidad autónoma. Valores absolutos",
        "name_key": "nombre_activos", "code_key": "activos", "unit_key": "unidad_id_activos", "scale_key": "escala_activos"},
}


def build(catalog, report):
    paro = next(e for e in catalog if e["id"] == "paro")
    by_rate = {s["code"]: s for s in paro["series"]}
    ok = {p["tasa"]: p for p in report["emparejadas"] if not p["fallos"] and p["periodos"] > 0}
    valid = [ok[code] for code in by_rate if code in ok]  # mismo orden que las series de la tasa
    out = {}
    for key, meta in ENTRIES.items():
        series = []
        for pair in valid:
            if pair.get(meta["unit_key"]) is None or pair.get(meta["scale_key"]) is None:
                raise SystemExit("El informe no incluye los identificadores de unidad: ejecute de nuevo descubrir_epa.py tras git pull.")
            rate = by_rate[pair["tasa"]]
            series.append({"code": pair[meta["code_key"]], "name": pair[meta["name_key"]].strip(),
                           "territory": rate["territory"], "category": rate["category"],
                           "unit_id": pair[meta["unit_key"]], "scale_id": pair[meta["scale_key"]]})
        if len({(s["territory"], s["category"]) for s in series}) != len(series):
            raise SystemExit("Hay territorio y categoría duplicados: revise el informe.")
        out[key] = {**{k: v for k, v in meta.items() if not k.endswith("_key")}, **{k: v for k, v in COMMON.items() if k not in meta},
                    "series": series}
    return out


def apply(catalog, report):
    entries = build(catalog, report)
    kept = [e for e in catalog if e["id"] not in entries]
    for entry in kept:
        if entry["id"] == "paro":
            entry["measures"] = MEASURES
    return kept + list(entries.values())


def main(argv):
    if len(argv) != 1:
        print(__doc__)
        return 2
    report = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    path = ROOT / "catalog.json"
    catalog = json.loads(path.read_text(encoding="utf-8"))
    result = apply(catalog, report)
    path.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for entry in result[-2:]:
        print(f"{entry['id']}: {len(entry['series'])} series")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
