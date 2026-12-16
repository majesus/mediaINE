"""Pruebas de tools/sincronizar_nombres.py con respuestas simuladas (sin red)."""
import copy
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("sincronizar_nombres", Path(__file__).resolve().parents[1] / "tools" / "sincronizar_nombres.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)

CATALOG = [{"id": "paro", "series": [{"code": "T1", "name": "x", "unit_id": 135, "scale_id": 1}]},
           {"id": "paro-parados", "series": [{"code": "P1", "name": "Total Nacional. Ambos sexos. 16 y más años. Parados. Personas.", "unit_id": 3, "scale_id": 4}]},
           {"id": "paro-activos", "series": [{"code": "A1", "name": "Activos. Ambos sexos. Total Nacional. Total. Valor absoluto.", "unit_id": 3, "scale_id": 4}]}]


def fake(path):
    code = path.split("DATOS_SERIE/")[1].split("?")[0]
    if code == "P1":
        return {"COD": "P1", "Nombre": "Total Nacional. Ambos sexos. Total. Parados. Valor absoluto. ", "FK_Unidad": 3, "FK_Escala": 4}
    if code == "A1":
        return {"COD": "A1", "Nombre": "Total Nacional. Ambos sexos. Total. Activos. Valor absoluto. ", "FK_Unidad": 3, "FK_Escala": 4}
    raise AssertionError(code)


class SincronizarNombresTests(unittest.TestCase):
    def test_collects_only_the_epa_measure_entries(self):
        names = tool.collect(CATALOG, fake)
        self.assertEqual(set(names), {"P1", "A1"})
        self.assertEqual(names["P1"]["nombre"], "Total Nacional. Ambos sexos. Total. Parados. Valor absoluto.")

    def test_apply_updates_names_when_unit_and_scale_match(self):
        names = tool.collect(CATALOG, fake)
        catalog = copy.deepcopy(CATALOG)
        self.assertEqual(tool.apply(catalog, names), 2)
        self.assertEqual(catalog[1]["series"][0]["name"], "Total Nacional. Ambos sexos. Total. Parados. Valor absoluto.")
        self.assertEqual(catalog[0]["series"][0]["name"], "x")

    def test_apply_refuses_unit_mismatch_or_errors(self):
        names = tool.collect(CATALOG, fake)
        names["P1"]["scale_id"] = 1
        with self.assertRaises(SystemExit):
            tool.apply(copy.deepcopy(CATALOG), names)
        with self.assertRaises(SystemExit):
            tool.apply(copy.deepcopy(CATALOG), {"P1": {"error": "x"}, "A1": names["A1"]})

    def test_collect_reports_wrong_code_instead_of_guessing(self):
        bad = lambda path: {"COD": "OTRO", "Nombre": "n", "FK_Unidad": 3, "FK_Escala": 4}
        self.assertIn("error", tool.collect(CATALOG, bad)["P1"])


if __name__ == "__main__":
    unittest.main()
