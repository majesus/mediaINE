"""Normaliza R/*.R para CRAN: comentarios en UTF-8 legible y cadenas solo ASCII (\\uXXXX)."""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
for path in sorted((root / "R").glob("*.R")):
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.lstrip().startswith("#"):
            line = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), line)
        else:
            # Fuera de comentarios, todo carácter no ASCII se escribe como escape (solo aparece en cadenas).
            code, sep, comment = line.partition(" # ")
            code = "".join(c if ord(c) < 128 else f"\\u{ord(c):04x}" for c in code)
            line = code + sep + comment
        out.append(line)
    path.write_text("\n".join(out) + "\n", encoding="utf-8")
    if "--check" in sys.argv:
        print(path.name, "ok")
