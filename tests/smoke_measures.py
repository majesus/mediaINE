"""Prueba opcional de Chromium: selector «Ver como» de la EPA (tasa, parados, activos). Requiere MEDIAINE_URL."""
import json
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ui import pick_territories  # noqa: E402
from playwright.sync_api import expect, sync_playwright  # noqa: E402

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
samples = json.loads((root / "snapshots.json").read_text(encoding="utf-8"))
specs = {s["code"]: (e, s) for e in catalog for s in e["series"]}
url = os.getenv("MEDIAINE_URL", "http://127.0.0.1:8000")


def body(code, n):
    entry, spec = specs[code]
    base = samples.get(code) or samples["EPA667825"]
    scale = 1 if entry["unit"] == "%" else 220 + (sum(map(ord, spec["territory"])) % 50)
    points = [{**p, "value": round(p["value"] * scale, 1), "status": "Definitivo", "status_code": 1} for p in base["points"][-n:]]
    return {**base, "series": code, "territory": spec["territory"], "category": spec["category"], "unit": entry["unit"],
            "official_series_name": spec["name"], "indicator": entry["indicator"], "basis": entry["basis"],
            "table": entry["table"], "requested_periods": n, "points": points}


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("MEDIAINE_CHROMIUM"), args=["--no-sandbox"])
    for width in (1253, 390):
        page = browser.new_page(viewport={"width": width, "height": 900}, accept_downloads=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route("**/api/series?*", lambda route: route.fulfill(
            json=body(parse_qs(urlsplit(route.request.url).query)["code"][0], int(parse_qs(urlsplit(route.request.url).query)["n"][0]))))
        page.goto(url)
        page.locator('[data-id="paro-andalucia"]').click()
        expect(page.locator("#report:not([hidden])")).to_be_visible()
        group = page.locator("#measure-group")
        expect(group).to_be_visible()
        expect(page.locator("#switch-measure")).to_be_hidden()
        expect(group.locator("button")).to_have_text(["Tasa de paro (%)", "Personas paradas", "Población activa"])
        expect(group.locator('button[data-measure="paro"]')).to_have_attribute("aria-pressed", "true")
        # Dos territorios: el cambio de medida conserva territorios y sexo.
        pick_territories(page, "Extremadura", "Navarra, Comunidad Foral de")
        expect(page.locator("#plot path[data-curve]")).to_have_count(2)
        group.locator('button[data-measure="paro-parados"]').click()
        expect(page.locator("#indicator")).to_contain_text("Personas paradas")
        expect(page.locator("#territory-summary")).to_contain_text("Extremadura")
        expect(page.locator("#territory-summary")).to_contain_text("Navarra")
        expect(page.locator("#plot path[data-curve]")).to_have_count(2)
        expect(page.locator("#plot")).to_contain_text("miles de personas")
        expect(page.locator("#plot")).to_contain_text("Base: Parados de 16 o más años")
        expect(page.locator("#unit")).to_contain_text("miles de personas")
        expect(page.locator("#descriptive-warning")).to_contain_text("error de muestreo")
        expect(page.locator("#descriptive-formula")).to_contain_text("miles de personas")
        row = page.locator("#descriptive-rows tr").first
        assert "▲" in row.inner_text() or "▼" in row.inner_text()
        group.locator('button[data-measure="paro-activos"]').click()
        expect(page.locator("#indicator")).to_contain_text("Población activa")
        expect(page.locator("#plot")).to_contain_text("Base: Activos de 16 o más años")
        with page.expect_download() as d:
            page.locator("#csv").click()
        csv = Path(d.value.path()).read_text(encoding="utf-8-sig")
        assert "miles de personas" in csv and "Población activa" in csv and "Activos de 16 o más años" in csv
        group.locator('button[data-measure="paro"]').click()
        expect(page.locator("#indicator")).to_contain_text("Tasa de paro")
        expect(page.locator("#plot path[data-curve]")).to_have_count(2)
        # Comparación territorial de los activos (peso sobre España).
        pick_territories(page, "Extremadura")
        group.locator('button[data-measure="paro-activos"]').click()
        page.locator("#compare-territory").click()
        expect(page.locator("#territorial-table")).to_be_visible()
        expect(page.locator("#territorial-extra-head")).to_have_text("Peso (%)")
        expect(page.locator("#territorial-value-head")).to_have_text("Miles de personas")
        expect(page.locator("#territorial-summary")).to_contain_text("población activa de España")
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        assert not errors, errors
        page.close()
        print(f"PASS {width}px: selector Ver como (tasa, parados, activos)")
    browser.close()
