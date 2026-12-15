"""Prueba opcional de Chromium: combinar territorios (p. ej. Extremadura y Navarra). Requiere MEDIAINE_URL."""
import json
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ui import open_menu, pick_territories  # noqa: E402
from playwright.sync_api import expect, sync_playwright  # noqa: E402

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
samples = json.loads((root / "snapshots.json").read_text(encoding="utf-8"))
specs = {s["code"]: (e, s) for e in catalog for s in e["series"]}
url = os.getenv("MEDIAINE_URL", "http://127.0.0.1:8000")


drop_last = {"territory": None}


def body(code, n):
    entry, spec = specs[code]
    base = samples.get(code) or samples["EPA667825"]
    shift = (sum(map(ord, spec["territory"])) % 17) / 10 if code not in samples else 0
    points = [{**p, "value": round(p["value"] + shift, 2)} for p in base["points"][-n:]]
    if spec["territory"] == drop_last["territory"]:
        points = points[:-1]
    return {**base, "series": code, "territory": spec["territory"], "category": spec["category"],
            "official_series_name": spec["name"], "indicator": entry["indicator"], "requested_periods": n, "points": points}


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("MEDIAINE_CHROMIUM"), args=["--no-sandbox"])
    for width in (1253, 390):
        page = browser.new_page(viewport={"width": width, "height": 900}, accept_downloads=True)
        errors, queries = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def serve(route):
            q = parse_qs(urlsplit(route.request.url).query)
            queries.append(specs[q["code"][0]][1]["territory"])
            route.fulfill(json=body(q["code"][0], int(q["n"][0])))
        page.route("**/api/series?*", serve)
        page.goto(url)
        page.locator('[data-id="paro-andalucia"]').click()
        expect(page.locator("#report:not([hidden])")).to_be_visible()
        # Dos territorios con una sola opción de sexo.
        pick_territories(page, "Extremadura", "Navarra, Comunidad Foral de")
        expect(page.locator("#territory-summary")).to_contain_text("Extremadura")
        expect(page.locator("#territory-summary")).to_contain_text("Navarra")
        expect(page.locator("#plot path[data-curve]")).to_have_count(2)
        expect(page.locator("#latest")).to_contain_text("2 series")
        expect(page.locator("#plot")).to_contain_text("Varios territorios")
        # Base estadística al pie del gráfico (también en el SVG), la tabla y las fuentes.
        expect(page.locator("#plot")).to_contain_text("Base: Tasa de paro = 100")
        expect(page.locator("#rows-caption")).to_contain_text("población activa")
        expect(page.locator("#source")).to_contain_text("Definición y base")
        expect(page.locator("#descriptive-warning")).to_contain_text("Base: ")
        expect(page.locator("#scope")).to_contain_text("Extremadura")
        expect(page.locator("#table-head")).to_contain_text("Serie")
        expect(page.locator("#rows")).to_contain_text("Navarra")
        expect(page.locator("#descriptive-summary")).to_contain_text("Extremadura")
        expect(page.locator("#descriptive-summary")).to_contain_text("Navarra")
        expect(page.locator("#territorial")).to_be_hidden()
        assert {"Extremadura", "Navarra, Comunidad Foral de"} <= set(queries)
        assert page.locator("#svg-download").is_enabled()
        with page.expect_download() as d:
            page.locator("#csv").click()
        csv = Path(d.value.path()).read_text(encoding="utf-8-sig")
        assert "Extremadura" in csv and "Navarra" in csv and "definicion_base" in csv and "población activa" in csv
        # Fechas: una serie sin el último periodo no se rellena ni se alinea; se avisa y se declara su rango.
        expect(page.locator("#source")).to_contain_text("Periodos:")
        drop_last["territory"] = "Navarra, Comunidad Foral de"
        page.locator("#submit").click()
        expect(page.locator("#descriptive-warning")).to_contain_text("no terminan en el mismo periodo")
        expect(page.locator("#descriptive-warning")).to_contain_text("no se rellena ni se alinea")
        expect(page.locator("#descriptive-rows tr").nth(1)).to_contain_text("—")
        drop_last["territory"] = None
        page.locator("#submit").click()
        expect(page.locator("#descriptive-warning")).not_to_contain_text("no terminan en el mismo periodo")
        # Límite de cuatro series: con dos territorios, solo se admite una segunda opción de sexo.
        open_menu(page, "category")
        page.get_by_role("checkbox", name="Hombres", exact=True).check()
        expect(page.locator("#plot path[data-curve]")).to_have_count(4)
        expect(page.locator("#category input:not(:checked)").first).to_be_disabled()
        expect(page.locator('#territory-list input:not(:checked)').first).to_be_disabled()
        # No se puede dejar el selector sin territorio.
        open_menu(page, "territory")
        page.locator('#territory-list input[value="Extremadura"]').uncheck()
        page.locator('#territory-list input[value="Navarra, Comunidad Foral de"]').click()
        assert page.locator("#territory-list input:checked").count() == 1
        expect(page.locator("#territory-summary")).to_be_visible()
        overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth")
        assert overflow <= 0, f"desbordamiento horizontal de {overflow}px a {width}px"
        assert not errors, errors
        print(f"PASS {width}px: comparación de territorios, límite de series, tabla, CSV y sin desbordamiento")
