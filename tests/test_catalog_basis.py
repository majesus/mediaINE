"""Cada indicador del catálogo declara su definición y base estadística (se muestra al pie de gráficos y tablas)."""
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class CatalogBasisTests(unittest.TestCase):
    def test_every_entry_has_a_short_basis(self):
        for entry in json.loads((ROOT / "catalog.json").read_text(encoding="utf-8")):
            basis = entry.get("basis")
            self.assertIsInstance(basis, str, entry["id"])
            self.assertTrue(40 <= len(basis) <= 160, f"{entry['id']}: la base debe caber al pie de un gráfico móvil")

    def test_unemployment_rate_names_its_denominator(self):
        entry = next(e for e in json.loads((ROOT / "catalog.json").read_text(encoding="utf-8")) if e["id"] == "paro")
        self.assertIn("población activa", entry["basis"])
        self.assertIn("no sobre la población total", entry["basis"])


if __name__ == "__main__":
    unittest.main()
