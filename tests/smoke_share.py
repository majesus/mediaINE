"""Prueba opcional de Chromium: «% sobre el total del territorio» (población y EPA). Requiere MEDIAINE_URL."""
import json
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ui import open_menu, pick, pick_territories  # noqa: E402
from playwright.sync_api import expect, sync_playwright  # noqa: E402

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
samples = json.loads((root / "snapshots.json").read_text(encoding="utf-8"))
specs = {s["code"]: (e, s) for e in catalog for s in e["series"]}
url = os.getenv("MEDIAINE_URL", "http://127.0.0.1:8000")
FRACTION = {"Mujeres": 0.51, "Hombres": 0.49}  # cociente conocido: 51 % de mujeres


def body(code, n):
    entry, spec = specs[code]
    base = samples.get(code) or next(v for c, v in samples.items() if specs[c][0]["id"] == entry["id"] or specs[c][0]["frequency"] == entry["frequency"])
    total = 1000 + sum(map(ord, spec["territory"])) % 50
    k = FRACTION.get(spec["category"], 1)
    points = [{**p, "value": round(total * k, 2), "status": "Definitivo", "status_code": 1} for p in base["points"][-n:]]
    return {**base, "series": code, "territory": spec["territory"], "category": spec["category"], "unit": entry["unit"],
            "official_series_name": spec["name"], "indicator": entry["indicator"], "basis": entry["basis"],
            "table": entry["table"], "requested_periods": n, "points": points,
            "series_url": "https://x/" + code, "api_url": "https://x/api/" + code}


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("MEDIAINE_CHROMIUM"), args=["--no-sandbox"])
    for width in (1253, 390):
        page = browser.new_page(viewport={"width": width, "height": 900})
        errors, seen = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def fulfil(route):
            q = parse_qs(urlsplit(route.request.url).query)
            seen.append(q["code"][0])
            route.fulfill(json=body(q["code"][0], int(q["n"][0])))
        page.route("**/api/series?*", fulfil)
        page.goto(url)
        page.locator('[data-id="poblacion-total"]').click()
        expect(page.locator("#report:not([hidden])")).to_be_visible()
        pick_territories(page, "Andalucía", "Aragón")
        open_menu(page, "category")
        page.locator('#category input[value="Mujeres"]').check()
        page.locator('#category input[value="Total"]').uncheck()
        expect(page.locator("#report:not([hidden])")).to_be_visible()
        pick(page, "display-mode", "share")
        expect(page.locator("#plot path[data-curve]")).to_have_count(2)
        expect(page.locator("#descriptive-summary")).to_contain_text("51 % del total del territorio")
        expect(page.locator("#descriptive-warning")).to_contain_text("composición del total")
        expect(page.locator("#descriptive-caption")).to_contain_text("% sobre el total del territorio")
        expect(page.locator("#source")).to_contain_text("Cociente derivado por mediaINE")
        assert any(specs[c][1]["category"] == "Total" for c in seen), "no se consultó el total"
        with page.expect_download() as d:
            page.locator("#csv").click()
        csv = Path(d.value.path()).read_text(encoding="utf-8-sig")
        assert '"%"' in csv and "% sobre el total del territorio" in csv, csv[:300]
        pick_territories(page, "Aragón")
        expect(page.locator("#compare-territory")).to_be_visible()
        page.locator("#compare-territory").click()
        expect(page.locator("#territorial-table")).to_be_visible()
        expect(page.locator("#territorial-value-head")).to_have_text("% del total")
        expect(page.locator("#territorial-extra-head")).to_have_text("Dif. con España (pp)")
        expect(page.locator("#territorial-formula")).to_contain_text("mismo territorio y periodo")
        # EPA: porcentaje de mujeres entre las personas paradas (no es la tasa de paro).
        page.locator('#category-menu').count()
        page.locator('[data-id="paro-andalucia"]').click()
        page.locator('#measure-group button[data-measure="paro-parados"]').click()
        open_menu(page, "category")
        page.locator('#category input[value="Mujeres"]').check()
        for other in ("Ambos sexos", "Hombres"):
            if page.locator(f'#category input[value="{other}"]').is_checked():
                page.locator(f'#category input[value="{other}"]').uncheck()
        pick(page, "display-mode", "share")
        expect(page.locator("#descriptive-warning")).to_contain_text("no es la tasa de paro")
        expect(page.locator("#descriptive-warning")).to_contain_text("error de muestreo")
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        assert not errors, errors
        print(f"PASS {width}px: % sobre el total del territorio")
        page.close()
