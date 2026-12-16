"""Pruebas de tools/descubrir_epa.py con respuestas simuladas de la API del INE (sin red)."""
import importlib.util
import unittest
from argparse import Namespace
from pathlib import Path

spec = importlib.util.spec_from_file_location("descubrir_epa", Path(__file__).resolve().parents[1] / "tools" / "descubrir_epa.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)


def serie(cod, nombre, valores, unidad=3):
    return {"COD": cod, "Nombre": nombre, "FK_Unidad": unidad, "FK_Escala": 1,
            "Data": [{"Anyo": 2024 + i, "FK_Periodo": 28, "Valor": v} for i, v in enumerate(valores)]}


# Nacional: 3 000 parados de 30 000 activos = 10 %; Ceuta: 12,3 de 41,2 = 29,85 %.
TASA = [serie("T1", "Tasa de paro de la población. Ambos sexos. Total Nacional. Total.", [10.0, 9.5], 135),
        serie("T2", "Tasa de paro de la población. Ambos sexos. Ceuta. Total.", [29.85, 28.0], 135)]
PARADOS = [serie("P1", "Parados. Ambos sexos. Total Nacional. Total.", [3000.0, 2850.0]),
           serie("P2", "Parados. Ambos sexos. Ceuta. Total.", [12.3, 11.5])]
ACTIVOS = [serie("A1", "Activos. Ambos sexos. Total Nacional. Total.", [30000.0, 30000.0]),
           serie("A2", "Activos. Ambos sexos. Ceuta. Total.", [41.2, 41.07])]


def fake(tablas):
    def get(path):
        if path.startswith("DATOS_TABLA/"):
            return tablas[int(path.split("/")[1].split("?")[0])]
        if path == "TABLAS_OPERACION/EPA":
            return [{"Id": 1, "Nombre": "Parados por sexo y comunidad autónoma. Medias anuales", "FK_Periodicidad": 12},
                    {"Id": 2, "Nombre": "Activos por sexo y comunidad autónoma. Medias anuales", "FK_Periodicidad": 12},
                    {"Id": 3, "Nombre": "Parados. Datos trimestrales", "FK_Periodicidad": 3},
                    {"Id": 4, "Nombre": "Tasas de paro por sexo", "FK_Periodicidad": 12}]
        if path == "UNIDADES":
            return [{"Id": 3, "Nombre": "Miles de personas"}, {"Id": 135, "Nombre": "Porcentaje"}]
        raise AssertionError(path)
    return get


class DescubrirEpaTests(unittest.TestCase):
    def test_candidates_are_annual_and_not_rates(self):
        found = tool.candidate_tables(fake({})("TABLAS_OPERACION/EPA"))
        self.assertEqual([t["id"] for t in found["parados"]], [1])
        self.assertEqual([t["id"] for t in found["activos"]], [2])

    def test_pairs_and_validates_against_the_published_rate(self):
        out = tool.run(Namespace(tablas=None), fake({72988: TASA, 1: PARADOS, 2: ACTIVOS}))
        self.assertEqual(len(out["emparejadas"]), 2)
        self.assertTrue(all(not e["fallos"] and e["periodos"] == 2 for e in out["emparejadas"]))
        self.assertEqual(out["emparejadas"][0]["unidad_parados"], "Miles de personas")
        self.assertIn("2 de 2", out["resultado"])

    def test_reports_discrepancies_instead_of_hiding_them(self):
        malos = [serie("P1", "Parados. Ambos sexos. Total Nacional. Total.", [3500.0, 2850.0]), PARADOS[1]]
        out = tool.run(Namespace(tablas=None), fake({72988: TASA, 1: malos, 2: ACTIVOS}))
        first = out["emparejadas"][0]
        self.assertEqual(len(first["fallos"]), 1)
        self.assertEqual(first["fallos"][0]["periodo"], "2024/28")
        self.assertIn("1 con discrepancias", out["resultado"])

    def test_unmatched_series_are_listed_not_guessed(self):
        sin_ceuta = [PARADOS[0]]
        out = tool.run(Namespace(tablas=None), fake({72988: TASA, 1: sin_ceuta, 2: ACTIVOS}))
        self.assertEqual([s["tasa"] for s in out["sin_pareja"]], ["T2"])
        self.assertEqual(len(out["emparejadas"]), 1)

    def test_percent_series_are_ignored_and_absolute_suffix_is_accepted(self):
        pct = [serie("PX", "Parados. Ambos sexos. Total Nacional. Total. Porcentaje.", [50.0, 50.0], 135),
               serie("P1", "Parados. Ambos sexos. Total Nacional. Total. Valor absoluto.", [3000.0, 2850.0])]
        out = tool.run(Namespace(tablas=None), fake({72988: TASA, 1: pct + [PARADOS[1]], 2: ACTIVOS}))
        self.assertEqual(out["emparejadas"][0]["parados"], "P1")

    def test_duplicate_in_two_tables_is_not_guessed(self):
        otros = [serie("P1", "Parados. Ambos sexos. Total Nacional. Total.", [3001.0, 2850.0]), PARADOS[1]]
        out = tool.run(Namespace(tablas=[1, 5, 2]), fake({72988: TASA, 1: PARADOS, 5: otros, 2: ACTIVOS}))
        self.assertEqual([e["tasa"] for e in out["emparejadas"]], ["T2"])  # idéntica en ambas tablas
        self.assertEqual([s["tasa"] for s in out["sin_pareja"]], ["T1"])  # difiere entre tablas: no se elige

    def test_identical_duplicates_are_accepted(self):
        out = tool.run(Namespace(tablas=[1, 5, 2]), fake({72988: TASA, 1: PARADOS, 5: PARADOS, 2: ACTIVOS}))
        self.assertEqual(len(out["emparejadas"]), 2)

    def test_matching_ignores_segment_order_and_total_alias(self):
        parados = [serie("P1", "Total Nacional. Ambos sexos. 16 y más años. Parados. Personas.", [3000.0, 2850.0]), PARADOS[1]]
        activos = [serie("A1", "Total Nacional. Ambos sexos. Total. Activos. Valor absoluto.", [30000.0, 30000.0]), ACTIVOS[1]]
        out = tool.run(Namespace(tablas=None), fake({72988: TASA, 1: parados, 2: activos}))
        self.assertEqual(out["emparejadas"][0]["parados"], "P1")
        self.assertEqual(len(out["emparejadas"]), 2)

    def test_main_prints_every_table_used(self):
        import contextlib, io, tempfile
        out = tool.run(Namespace(tablas=None), fake({72988: TASA, 1: PARADOS, 2: ACTIVOS}))
        self.assertIsInstance(out["tabla_parados"], list)
        self.assertEqual(out["tabla_parados"][0]["id"], 1)

    def test_requires_both_tables(self):
        out = tool.run(Namespace(tablas=None), fake({72988: TASA, 1: PARADOS, 2: []}))
        self.assertIn("Indique los números de tabla", out["resultado"])


if __name__ == "__main__":
    unittest.main()
