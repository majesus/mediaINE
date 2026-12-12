"""Regenera worker/series.js a partir de catalog.json (lista blanca de series del Worker)."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
codes = [s["code"] for e in json.loads((root / "catalog.json").read_text(encoding="utf-8")) for s in e["series"]]
(root / "worker" / "series.js").write_text(
    "// Generado por worker/build_series.py. No editar a mano.\nexport const SERIES = new Set(" + json.dumps(codes) + ");\n",
    encoding="utf-8")
print(len(codes), "series")
