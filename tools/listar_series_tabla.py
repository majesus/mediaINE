"""Lista las series de una tabla del INE (código, nombre, unidad, escala y último periodo).

Uso: python tools/listar_series_tabla.py 76125 [salida.tsv]
Sirve para ampliar el catálogo siguiendo el protocolo del README: confirme el código
exacto de cada serie (por ejemplo, la variación mensual del IPC) antes de añadirlo.
"""
import json
import sys
from urllib.request import Request, urlopen

API = "https://servicios.ine.es/wstempus/js/es/DATOS_TABLA/{}?nult=1"


def main(argv):
    if not argv or not argv[0].isdigit():
        print(__doc__)
        return 2
    req = Request(API.format(argv[0]), headers={"Accept": "application/json", "User-Agent": "mediaINE-tools/0.1"})
    with urlopen(req, timeout=30) as res:
        series = json.load(res)
    lines = ["codigo\tnombre\tunidad_id\tescala_id\tultimo_periodo\tultimo_valor"]
    for s in series:
        last = (s.get("Data") or [{}])[-1]
        lines.append("\t".join(str(x) for x in (s.get("COD"), s.get("Nombre"), s.get("FK_Unidad"), s.get("FK_Escala"),
                                                f'{last.get("Anyo")}/{last.get("FK_Periodo")}', last.get("Valor"))))
    text = "\n".join(lines) + "\n"
    if len(argv) > 1:
        with open(argv[1], "w", encoding="utf-8") as out:
            out.write(text)
        print(f"{len(series)} series guardadas en {argv[1]}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
