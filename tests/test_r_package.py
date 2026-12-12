"""El paquete de R distribuye exactamente la misma interfaz y los mismos datos que la web."""
import re
import unittest
from pathlib import Path

import server

ROOT = Path(__file__).resolve().parents[1]
PKG = ROOT / "r"


class RPackageSync(unittest.TestCase):
    def test_interface_is_identical(self):
        web = {p.relative_to(ROOT / "web"): p.read_bytes() for p in (ROOT / "web").rglob("*") if p.is_file()}
        inst = {p.relative_to(PKG / "inst" / "www"): p.read_bytes() for p in (PKG / "inst" / "www").rglob("*") if p.is_file()}
        self.assertEqual(sorted(web), sorted(inst), "Ejecuta python r/tools/sync_web.py")
        for name, data in web.items():
            self.assertEqual(data, inst[name], f"{name} difiere: ejecuta python r/tools/sync_web.py")

    def test_reference_data_is_identical(self):
        for name in ("catalog.json", "presets.json", "snapshots.json"):
            self.assertEqual((ROOT / name).read_bytes(), (PKG / "inst" / "extdata" / name).read_bytes(), name)

    def test_same_static_whitelist(self):
        text = (PKG / "R" / "api.R").read_text(encoding="utf-8")
        block = text[text.index("STATIC_FILES <- c("):text.index(")", text.index("STATIC_FILES <- c("))]
        r_files = dict(re.findall(r'"(/[^"]*)" = "([^"]+)"', block))
        py_files = {path: name for path, (name, _mime) in server.FILES.items()}
        self.assertEqual(r_files, py_files)

    def test_r_code_is_ascii_outside_comments(self):
        for path in (PKG / "R").glob("*.R"):
            for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                code = line.split("#", 1)[0] if not line.lstrip().startswith("#") else ""
                self.assertTrue(code.isascii(), f"{path.name}:{n} contiene caracteres no ASCII fuera de comentarios")


if __name__ == "__main__":
    unittest.main()
