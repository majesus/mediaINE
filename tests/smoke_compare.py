"""Prueba opcional de Chromium para la comparación territorial. python tests/smoke_compare.py con mediaINE en MEDIAINE_URL."""
import json
import os
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
samples = json.loads((root / "snapshots.json").read_text(encoding="utf-8"))
specs = {s["code"]: (e, s) for e in catalog for s in e["series"]}
url = os.getenv("MEDIAINE_URL", "http://127.0.0.1:8000")
missing = os.getenv("MEDIAINE_MISSING", "Aragón")


def body(code, n):
    entry, spec = specs[code]
    base = samples.get(code) or samples["EPA667825" if entry["id"] == "paro" else "IPC290750" if entry["id"].startswith("ipc") else "ECP320"]
    shift = (sum(map(ord, spec["territory"])) % 17) / 10 if code not in samples else 0
    points = [{**p, "value": round(p["value"] + shift, 2)} for p in base["points"][-n:]]
    return {**base, "series": code, "territory": spec["territory"], "category": spec["category"],
            "official_series_name": spec["name"], "indicator": entry["indicator"], "requested_periods": n, "points": points}


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("MEDIAINE_CHROMIUM"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1253, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    fail = {"on": False}

    def serve(route):
        q = parse_qs(urlsplit(route.request.url).query)
        code, n = q["code"][0], int(q["n"][0])
        if fail["on"] and specs[code][1]["territory"] == missing:
            route.fulfill(status=502, json={"error": "El INE no está disponible."})
            return
        route.fulfill(json=body(code, n))
    page.route("**/api/series?*", serve)
    page.goto(url)
    page.locator('[data-id="paro-andalucia"]').click()
    expect(page.locator("#territorial")).to_be_visible()
    expect(page.locator("#window-notes")).to_contain_text("Solo se compara con el intervalo mostrado")
    expect(page.locator("#descriptive-warning")).to_contain_text("error de muestreo")
    page.locator("#compare-territory").click()
    expect(page.locator("#territorial-table")).to_be_visible()
    expect(page.locator("#territorial-rows tr")).to_have_count(20)
    expect(page.locator("#territorial-rows tr.is-selected")).to_have_count(1)
    expect(page.locator("#territorial-summary")).to_contain_text("Ocupa la posición")
    expect(page.locator("#territorial-rows tr").first).to_contain_text("España")
    # Falta un territorio: sin posición.
    fail["on"] = True
    page.locator("#compare-territory").click()
    expect(page.locator("#territorial-notes")).to_contain_text("Aragón")
    expect(page.locator("#territorial-summary")).to_contain_text("No se calcula la posición")
    # Población: peso sobre España y crecimiento medio anual.
    page.locator('[data-id="poblacion-total"]').click()
    expect(page.locator("#window-notes")).to_contain_text("crecimiento medio anual equivalente")
    fail["on"] = False
    page.locator("#compare-territory").click()
    expect(page.locator("#territorial-extra-head")).to_have_text("Peso sobre España (%)")
    # Cambiar de consulta limpia la comparación.
    page.locator('[data-id="ipc-general"]').click()
    expect(page.locator("#territorial")).to_be_hidden()
    # Variación mensual del IPC como serie oficial independiente, conservando el grupo elegido.
    expect(page.locator("#switch-measure")).to_have_text("Ver variación mensual")
    page.locator("#switch-measure").click()
    expect(page.locator("#indicator")).to_have_text("IPC: variación mensual (base 2025)")
    expect(page.locator("#report:not([hidden]) #mode[data-mode=directo]")).to_be_visible()
    expect(page.locator("#scope")).to_contain_text("variación mensual")
    expect(page.locator("#switch-measure")).to_have_text("Ver variación interanual")
    expect(page.locator("#descriptive-caption")).to_contain_text("Variaciones mensuales")
    page.locator("#switch-measure").click()
    expect(page.locator("#indicator")).to_have_text("IPC: variación interanual (base 2025)")
    assert not errors, errors
    print("PASS: comparación territorial, ausencias, crecimiento y limpieza")
    browser.close()
