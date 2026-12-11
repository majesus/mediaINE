"""Regenera de forma atómica las nueve vistas iniciales desde las series oficiales."""
import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile

from server import API, PRESETS, ROOT, SERIES, ine_fetch, transform


def build_snapshots(fetch=ine_fetch, now=None):
    results = {}
    for preset in PRESETS:
        code = preset["code"]
        entry, spec = SERIES[code]
        url = f"{API}{code}?nult=24"
        raw = fetch(url)
        timestamp = now or datetime.now(timezone.utc).isoformat(timespec="seconds")
        result = transform(raw, entry, spec, 24, url, timestamp)
        if code in results or not any(p["value"] is not None for p in result["points"]):
            raise ValueError(f"{code}: vista inicial duplicada o sin datos.")
        results[code] = result
    return results


def main():
    snapshots = build_snapshots()
    filename = ROOT / "snapshots.json"
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=ROOT, delete=False) as out:
        temp = Path(out.name)
        json.dump(snapshots, out, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        out.write("\n")
    try:
        # Windows exige que el temporal esté cerrado antes de sustituirlo.
        temp.replace(filename)
    finally:
        temp.unlink(missing_ok=True)
    print(f"{len(snapshots)} vistas iniciales actualizadas en {filename.name}.")


if __name__ == "__main__":
    main()
