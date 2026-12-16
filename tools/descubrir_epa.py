"""Descubre y valida las series de parados y activos de la EPA frente a la tasa de paro del catálogo.

Uso (en un ordenador con acceso a servicios.ine.es):
    python tools/descubrir_epa.py                      # busca las tablas en la operación EPA
    python tools/descubrir_epa.py --tablas 1234 5678   # o prueba solo estas tablas candidatas

Qué hace, sin escribir nada en el catálogo:
 1. Lista las tablas de la operación EPA y conserva las anuales cuyo nombre trata de parados o de activos.
 2. Empareja cada serie de la tasa de paro del catálogo (tabla 72988) con su serie de parados y de activos
    por territorio y sexo (el resto del nombre de la serie debe coincidir exactamente).
 3. Comprueba, periodo a periodo, que tasa publicada ≈ 100 × parados / activos dentro del margen que
    imponen el redondeo de la tasa (2 decimales) y el de las cifras (0,1 miles de personas).
 4. Guarda `descubrimiento_epa.json` con las tablas, los códigos, las unidades y los fallos. Envíe ese fichero:
    solo se incorporan al catálogo series emparejadas y validadas, nunca códigos supuestos.
"""
import argparse
import json
import sys
import unicodedata
from pathlib import Path
from urllib.request import Request, urlopen

API = "https://servicios.ine.es/wstempus/js/es/{}"
ROOT = Path(__file__).resolve().parents[1]
TASA_TABLE = 72988
ANNUAL = 12  # FK_Periodicidad de las tablas anuales en la API Tempus


def fetch(path):
    req = Request(API.format(path), headers={"Accept": "application/json", "User-Agent": "mediaINE-tools/0.1"})
    with urlopen(req, timeout=60) as res:
        return json.load(res)


def plain(text):
    return "".join(c for c in unicodedata.normalize("NFD", text or "") if unicodedata.category(c) != "Mn").lower()


def segments(name):
    return [s.strip() for s in (name or "").strip().split(".") if s.strip()]


def candidate_tables(tables):
    """Tablas anuales cuyo nombre trata de parados o de activos (no de tasas ni de ocupados)."""
    found = {"parados": [], "activos": []}
    for table in tables:
        name = plain(table.get("Nombre"))
        if table.get("FK_Periodicidad") not in (None, ANNUAL) or "tasa" in name:
            continue
        for key in found:
            if key[:-1] in name:  # "parad"/"activ" no sirve: "parados" -> "parado", "activos" -> "activo"
                found[key].append({"id": table.get("Id"), "nombre": table.get("Nombre")})
    return found


def index_by_tail(series, head_words):
    """Indexa las series por el resto del nombre tras la primera frase (territorio, sexo, edad...)."""
    index = {}
    for s in series:
        parts = segments(s.get("Nombre"))
        if parts and any(w in plain(parts[0]) for w in head_words):
            index.setdefault(tuple(plain(p) for p in parts[1:]), []).append(s)
    return index


ABSOLUTE = ("valor absoluto",)


def match(tail, index):
    """Serie cuyo nombre es exactamente `tail` (admite el sufijo «Valor absoluto»). Exige coincidencia única."""
    found = [v for key in (tail, tail + ABSOLUTE) for v in index.get(key, [])]
    return found[0] if len(found) == 1 else None


def match_any(tail, indexes):
    """Busca en varias tablas; solo vale si una única tabla ofrece la serie (nunca se elige entre duplicados)."""
    hits = [m for m in (match(tail, i) for i in indexes) if m]
    return hits[0] if len(hits) == 1 else None


def points(series):
    return {(p.get("Anyo"), p.get("FK_Periodo")): p.get("Valor") for p in series.get("Data") or [] if p.get("Valor") is not None}


def check(rate, unemployed, active):
    """Compara la tasa publicada con 100 × parados / activos en los periodos comunes."""
    r, u, a = points(rate), points(unemployed), points(active)
    common = sorted(set(r) & set(u) & set(a))
    worst, bad = 0.0, []
    for key in common:
        if a[key] <= 0:
            continue
        calc = 100 * u[key] / a[key]
        tolerance = 0.005 + 100 * 0.05 / a[key] * (1 + u[key] / a[key]) + 0.005
        diff = abs(calc - r[key])
        worst = max(worst, diff - tolerance)
        if diff > tolerance:
            bad.append({"periodo": f"{key[0]}/{key[1]}", "tasa": r[key], "calculada": round(calc, 4), "tolerancia": round(tolerance, 4)})
    return {"periodos": len(common), "fallos": bad}


def units(get=fetch):
    try:
        return {u.get("Id"): u.get("Nombre") for u in get("UNIDADES")}
    except Exception:  # la unidad se informa como desconocida; no se supone
        return {}


def run(args, get=fetch):
    out = {"tasa_tabla": TASA_TABLE, "candidatas": {}, "emparejadas": [], "sin_pareja": [], "resultado": None}
    rates = get(f"DATOS_TABLA/{TASA_TABLE}?nult=12")
    if args.tablas:
        tables = {"parados": [], "activos": []}
        for t in args.tablas:
            tables["parados"].append({"id": t, "nombre": "(indicada por el usuario)"})
            tables["activos"].append({"id": t, "nombre": "(indicada por el usuario)"})  # cada tabla se usa solo donde empareja
    else:
        tables = candidate_tables(get("TABLAS_OPERACION/EPA"))
    out["candidatas"] = tables
    names = units(get)
    indexes = {"parados": [], "activos": []}
    used = {"parados": [], "activos": []}
    for kind, head in (("parados", ["parad"]), ("activos", ["activ"])):
        for table in tables[kind]:
            try:
                series = get(f"DATOS_TABLA/{table['id']}?nult=12")
            except Exception as error:
                out.setdefault("errores", []).append(f"Tabla {table['id']}: {error}")
                continue
            out.setdefault("diagnostico", {})[str(table["id"])] = {
                "series": len(series),
                "unidades": sorted({str(names.get(x.get("FK_Unidad"), x.get("FK_Unidad"))) for x in series}),
                "ejemplos": [x.get("Nombre") for x in series[:4]],
            }
            # solo cifras absolutas: se descartan las series cuya unidad es un porcentaje
            series = [x for x in series if "orcentaje" not in str(names.get(x.get("FK_Unidad"), ""))]
            index = index_by_tail(series, head)
            hits = sum(1 for rate in rates if match(tuple(plain(p) for p in segments(rate.get("Nombre"))[1:]), index))
            if hits:
                used[kind].append({**table, "series_emparejadas": hits})
                indexes[kind].append(index)
    out["diagnostico_tasa"] = [r.get("Nombre") for r in rates[:3]]
    if not (used["parados"] and used["activos"]):
        out["resultado"] = "No se encontraron tablas de parados y de activos que se emparejen con la tasa. Indique los números de tabla con --tablas."
        return out
    ip, ia = indexes["parados"], indexes["activos"]
    tp, ta = used["parados"], used["activos"]
    failures = 0
    for rate in rates:
        tail = tuple(plain(p) for p in segments(rate.get("Nombre"))[1:])
        u, a = match_any(tail, ip), match_any(tail, ia)
        if not (u and a):
            out["sin_pareja"].append({"tasa": rate.get("COD"), "nombre": rate.get("Nombre"), "parados": bool(u), "activos": bool(a)})
            continue
        result = check(rate, u, a)
        failures += bool(result["fallos"]) or result["periodos"] == 0
        out["emparejadas"].append({"tasa": rate.get("COD"), "nombre_tasa": rate.get("Nombre"),
                                   "parados": u.get("COD"), "nombre_parados": u.get("Nombre"),
                                   "activos": a.get("COD"), "nombre_activos": a.get("Nombre"),
                                   "unidad_parados": names.get(u.get("FK_Unidad"), f"id {u.get('FK_Unidad')}"),
                                   "unidad_activos": names.get(a.get("FK_Unidad"), f"id {a.get('FK_Unidad')}"),
                                   "escala_parados": u.get("FK_Escala"), "escala_activos": a.get("FK_Escala"), **result})
    out["tabla_parados"], out["tabla_activos"] = tp, ta
    ok = len(out["emparejadas"]) - failures
    out["resultado"] = (f"{len(out['emparejadas'])} de {len(rates)} series de tasa emparejadas; {ok} validan "
                        f"(tasa ≈ 100 × parados / activos), {failures} con discrepancias, {len(out['sin_pareja'])} sin pareja.")
    return out


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--tablas", nargs="*", type=int, help="números de tabla candidatos (opcional)")
    parser.add_argument("--salida", default="descubrimiento_epa.json")
    args = parser.parse_args(argv)
    try:
        out = run(args)
    except Exception as error:
        print(f"No se pudo consultar el INE: {error}", file=sys.stderr)
        return 1
    Path(args.salida).write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(out["resultado"])
    for key in ("tabla_parados", "tabla_activos"):
        if key in out:
            for table in out[key]:
                print(f"{key}: {table['id']} · {table['nombre']} ({table.get('series_emparejadas', '?')} series)")
    print(f"Informe completo en {args.salida}. Envíelo para incorporar las series validadas.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
