"""Pruebas de tools/incorporar_epa.py con un informe simulado de descubrir_epa.py."""
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("incorporar_epa", Path(__file__).resolve().parents[1] / "tools" / "incorporar_epa.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)

CATALOG = [{"id": "paro", "series": [
    {"code": "T1", "name": "Tasa. Ambos sexos. Total Nacional. Total.", "territory": "España", "category": "Ambos sexos", "unit_id": 135, "scale_id": 1},
    {"code": "T2", "name": "Tasa. Mujeres. Ceuta. De 16 a 19 años.", "territory": "Ceuta", "category": "Mujeres", "unit_id": 135, "scale_id": 1}]},
    {"id": "poblacion", "series": []}]


def pair(tasa, fallos=(), periodos=12, unit=3):
    return {"tasa": tasa, "parados": "P" + tasa, "nombre_parados": "Parados. X. ", "activos": "A" + tasa, "nombre_activos": "Activos. X. ",
            "unidad_id_parados": unit, "unidad_id_activos": unit, "escala_parados": 4, "escala_activos": 4,
            "periodos": periodos, "fallos": list(fallos)}


class IncorporarEpaTests(unittest.TestCase):
    def test_only_validated_pairs_of_catalog_rates_are_added(self):
        report = {"emparejadas": [pair("T1"), pair("T2", fallos=[{"periodo": "2017/28"}]), pair("T9")]}
        out = tool.apply([dict(e) for e in CATALOG], report)
        parados = next(e for e in out if e["id"] == "paro-parados")
        activos = next(e for e in out if e["id"] == "paro-activos")
        self.assertEqual([(s["code"], s["territory"], s["category"]) for s in parados["series"]], [("PT1", "España", "Ambos sexos")])
        self.assertEqual(activos["series"][0]["name"], "Activos. X.")
        self.assertEqual((parados["series"][0]["unit_id"], parados["series"][0]["scale_id"]), (3, 4))
        self.assertEqual(parados["unit"], "miles de personas")

    def test_is_idempotent_and_links_the_three_measures(self):
        report = {"emparejadas": [pair("T1")]}
        once = tool.apply([dict(e) for e in CATALOG], report)
        twice = tool.apply(once, report)
        self.assertEqual([e["id"] for e in twice].count("paro-parados"), 1)
        self.assertEqual([m["id"] for m in next(e for e in twice if e["id"] == "paro")["measures"]], ["paro", "paro-parados", "paro-activos"])

    def test_refuses_reports_without_unit_ids(self):
        bad = pair("T1"); del bad["unidad_id_parados"]
        with self.assertRaises(SystemExit):
            tool.apply([dict(e) for e in CATALOG], {"emparejadas": [bad]})


if __name__ == "__main__":
    unittest.main()
