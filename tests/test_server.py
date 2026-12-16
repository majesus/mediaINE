import copy
import json
import unittest
from unittest.mock import patch
from urllib.error import URLError

from server import API, CATALOG, SERIES, app, period, transform


def payload(spec, rows):
    return {"COD": spec["code"], "Nombre": spec["name"] + " ", "FK_Unidad": spec["unit_id"],
            "FK_Escala": spec["scale_id"], "Data": [
                {"Anyo": y, "FK_Periodo": p, "Valor": v, "Secreto": s, "FK_TipoDato": n}
                for y, p, v, s, n in rows
            ]}


def call(path, query="", method="GET"):
    statuses = []
    attrs = {"PATH_INFO": path, "QUERY_STRING": query, "REQUEST_METHOD": method}
    body = b"".join(app(attrs, lambda status, headers: statuses.append((status, dict(headers)))))
    return *statuses[0], body


class Tests(unittest.TestCase):
    def setUp(self):
        self.entry, self.spec = SERIES["IPC290750"]

    def transform(self, rows, limit=4):
        return transform(payload(self.spec, rows), self.entry, self.spec, limit, "url", "utc")

    def test_catalog(self):
        self.assertEqual(len(SERIES), 268)
        self.assertEqual(len(SERIES), sum(len(e["series"]) for e in CATALOG))
        pop, epa, ipc, ipcm, parados, activos = CATALOG
        self.assertEqual([len(x["series"]) for x in CATALOG], [60, 60, 14, 14, 60, 60])
        self.assertEqual({s["territory"] for s in pop["series"]}, {s["territory"] for s in epa["series"]})
        for territory in {s["territory"] for s in pop["series"]}:
            self.assertEqual({s["category"] for s in pop["series"] if s["territory"] == territory}, {"Total", "Hombres", "Mujeres"})
        for spec in ipc["series"]:
            self.assertEqual(spec["territory"], "España")
            self.assertTrue(spec["name"].endswith("Variación anual."))
            self.assertEqual(spec["unit_id"], 135)
        self.assertEqual([s["category"] for s in ipc["series"]], [s["category"] for s in ipcm["series"]])
        for annual, monthly in zip(ipc["series"], ipcm["series"]):
            self.assertEqual(monthly["name"], annual["name"].replace("Variación anual.", "Variación mensual."))
            self.assertNotEqual(monthly["code"], annual["code"])
            self.assertEqual((monthly["territory"], monthly["unit_id"], monthly["scale_id"]), ("España", 135, 1))
        self.assertEqual(ipcm["table"], ipc["table"])
        self.assertEqual(ipc["sibling"]["id"], ipcm["id"])
        self.assertEqual(ipcm["sibling"]["id"], ipc["id"])
        for e in CATALOG:
            self.assertEqual(len(e["series"]), len({(s["territory"], s["category"]) for s in e["series"]}))
            self.assertTrue(all(s["scale_id"] == (4 if e["id"] in ("paro-parados", "paro-activos") else 1) for s in e["series"]))
        for e in (parados, activos):
            self.assertEqual((e["unit"], e["frequency"], e["table"]), ("miles de personas", "anual", 66053 if e is parados else 66021))
            self.assertEqual([(s["territory"], s["category"]) for s in e["series"]], [(s["territory"], s["category"]) for s in epa["series"]])
            self.assertEqual([m["id"] for m in e["measures"]], ["paro", "paro-parados", "paro-activos"])
        self.assertEqual([m["id"] for m in epa["measures"]], ["paro", "paro-parados", "paro-activos"])

    def test_nine_guided_views_without_upstream(self):
        with patch("server.ine_fetch") as fake:
            status, _, body = call("/api/guided")
        fake.assert_not_called()
        self.assertEqual(status, "200 OK")
        r = json.loads(body)
        self.assertEqual(len(r["presets"]), 9)
        self.assertEqual(len({p["id"] for p in r["presets"]}), 9)
        expected = {p["code"] for p in r["presets"]}
        for code in expected.copy():
            entry, spec = SERIES[code]
            if entry["id"] in {"poblacion", "paro"}:
                expected.update(s["code"] for s in entry["series"] if s["territory"] == spec["territory"])
        self.assertEqual(expected, set(r["snapshots"]))
        for code, result in r["snapshots"].items():
            entry, spec = SERIES[code]
            self.assertEqual(result["table"], entry["table"])
            self.assertEqual(result["territory"], spec["territory"])
            self.assertEqual(result["category"], spec["category"])
            self.assertEqual(result["official_series_name"], spec["name"])
            self.assertEqual(result["api_url"], API + code + "?nult=24")
            self.assertTrue(result["extracted_at"].endswith("+00:00"))
            self.assertTrue(0 < len(result["points"]) <= 24)
            self.assertTrue(any(x["value"] is not None for x in result["points"]))
            self.assertEqual([x["order"] for x in result["points"]], sorted({x["order"] for x in result["points"]}))

    def test_periods_use_codes_not_utc_date(self):
        self.assertEqual(period("trimestral", 2026, 19)[0], "2026-T1")
        self.assertEqual(period("mensual", 2026, 1)[0], "2026-01")
        self.assertEqual(period("anual", 2026, 28)[0], "2026")
        with self.assertRaises(ValueError):
            period("anual", 2026, 22)

    def test_zero_na_secret_and_order(self):
        r = self.transform([(2026, 4, 99, True, 1), (2026, 2, 0, False, 2),
                            (2026, 3, None, False, 1), (2026, 1, -0.5, False, 3)])
        self.assertEqual([p["value"] for p in r["points"]], [-0.5, 0, None, None])
        self.assertEqual([p["status"] for p in r["points"]], ["Avance", "Provisional", "Sin dato", "Secreto estadístico"])

    def test_missing_month_not_fabricated_and_limit_is_latest(self):
        r = self.transform([(2026, 6, 2.2, False, 1), (2026, 1, 2.1, False, 1), (2026, 3, 2.0, False, 1)], 2)
        self.assertEqual([x["period"] for x in r["points"]], ["2026-03", "2026-06"])

    def test_reject_duplicate_and_swapped_units(self):
        with self.assertRaises(ValueError):
            self.transform([(2026, 1, 2, False, 1)] * 2)
        raw = payload(self.spec, [])
        for field in ("COD", "Nombre", "FK_Escala", "FK_Unidad"):
            alt = copy.deepcopy(raw)
            alt[field] = 123
            with self.assertRaises(ValueError):
                transform(alt, self.entry, self.spec, 4, "url", "utc")

    def test_scope_and_exact_upstream(self):
        raw = payload(self.spec, [(2026, 1, 2.3, False, 1)])
        with patch("server.ine_fetch", return_value=raw) as fake:
            status, headers, body = call("/api/series", "code=IPC290750&n=4")
        fake.assert_called_once_with(API + "IPC290750?nult=4")
        r = json.loads(body)
        self.assertEqual(status, "200 OK")
        self.assertEqual(r["points"][0]["value"], 2.3)
        self.assertEqual(r["table"], 76125)
        self.assertTrue(r["extracted_at"].endswith("+00:00"))
        self.assertEqual(headers["Cache-Control"], "no-store")

    def test_invalid_queries_never_call_upstream(self):
        with patch("server.ine_fetch") as fake:
            for q in ["", "code=EPA000&n=4", "code=IPC290750&n=999999", "code=IPC290750&n=4&n=8",
                      "code=https%3A%2F%2Fexample.invalid%2F&n=4", "code=&n=4"]:
                self.assertEqual(call("/api/series", q)[0], "400 Bad Request")
            fake.assert_not_called()

    def test_upstream_error_has_no_made_up_values(self):
        with patch("server.ine_fetch", side_effect=URLError("test")):
            s, _, body = call("/api/series", "code=IPC290750&n=4")
        self.assertEqual(s, "502 Bad Gateway")
        self.assertNotIn("points", json.loads(body))

    def test_entry_point_assets_and_http_methods(self):
        for path in ("/", "/app.js", "/legal.js", "/styles.css", "/api/catalog"):
            self.assertEqual(call(path)[0], "200 OK")
        self.assertEqual(call("/", method="HEAD")[2], b"")
        self.assertEqual(call("/", method="POST")[0], "405 Method Not Allowed")
        self.assertEqual(call("/server.py")[0], "404 Not Found")


if __name__ == "__main__":
    unittest.main()
