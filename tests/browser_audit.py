"""Prueba opcional con Playwright y Chromium. Ejecutar desde la raíz con server.py activo."""
import json
import os
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright, expect

def pick(page, name, value):
    """Elige una opción en los desplegables propios (el <select> nativo queda oculto)."""
    menu = page.locator(f"#{name}-menu")
    if not menu.get_attribute("open") and menu.get_attribute("open") != "":
        page.locator(f"#{name}-summary").click()
    page.locator(f'#{name}-list input[value="{value}"]').check()


catalog = json.loads(Path("catalog.json").read_text(encoding="utf-8"))
specs = {s["code"]: s for group in catalog for s in group["series"]}
snapshots = json.loads(Path("snapshots.json").read_text(encoding="utf-8"))
requests = []
paused = []


def respond(route):
    query = parse_qs(urlsplit(route.request.url).query)
    code = query["code"][0]
    if code.startswith("IPC"):
        route.fulfill(status=503, json={"error": "Sin red"})
        return
    requests.append(code)
    if 5 < len(requests) <= 10:
        paused.append(route)
        return
    # Respuestas sintéticas de la EPA con revisión de la cifra andaluza.
    spec = specs[code]
    data = dict(snapshots["EPA667825"], series=code, territory=spec["territory"],
                requested_periods=12, api_url=route.request.url)
    data["points"] = data["points"][-12:]
    data["points"][-1] = dict(data["points"][-1], value=16 if spec["territory"] == "Andalucía" else 10,
                              status="Provisional", status_code=2)
    route.fulfill(json=data)


def download(page):
    with page.expect_download() as event:
        page.click("#json")
    return json.loads(event.value.path().read_text(encoding="utf-8"))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/api/series?*", respond)
    page.goto(os.getenv("MEDIAINE_URL", "http://127.0.0.1:8000"))
    for query, code in [("IPC mensual", "IPC290752"), ("IPC interanual", "IPC290750"),
                        ("IPC mensual alimentos", "IPC290756"), ("IPC290750", "IPC290750")]:
        page.fill("#search", query)
        expect(page.get_by_role("option").first).to_have_attribute("data-code", code)
    page.fill("#search", "")
    page.click('#choices [data-code="IPC290750"]')
    page.click("#category-summary")
    page.check('input[value^="Alimentos"]')
    expect(page.locator("#common-label")).to_contain_text("oct. 2026")
    page.click("#common-label")
    expect(page.locator("#common-values")).to_contain_text("2,4 %")
    assert download(page)["coverage"]["common_periods"] == 11
    for count in ("4", "8", "12", "24"):
        pick(page, "count", count)
        for _ in range(2):
            page.click("#switch-measure")
            expect(page.locator("#count")).to_have_value(count)
            expect(page.locator("#category input:checked")).to_have_count(2)
    page.click('#choices [data-code="EPA667830"]')
    page.click("#compare-territory")
    expect(page.locator("#territorial-status")).to_contain_text("6–10")
    page.click("#cancel-territory")
    expect(page.locator("#compare-territory")).to_be_focused()
    expect(page.locator("#latest")).to_contain_text("15,23")
    assert len(requests) == 10
    for route in paused:
        route.abort()
    page.click("#compare-territory")
    expect(page.locator("#revision")).to_be_visible()
    expect(page.locator("#revision-text")).to_contain_text("16,00")
    assert len(requests) == 30
    for width in (320, 360, 560, 561, 1366):
        page.set_viewport_size({"width": width, "height": 760})
        row = page.locator("#territorial-rows tr").first
        assert row.inner_text().count("Provisional") == 1
        assert page.evaluate("document.documentElement.scrollWidth") <= width
    data = download(page)["territorial_comparison"]
    assert data["period"] == "2025" and data["reconciliation"]["discrepancy"]
    assert len(data["sources"]) == 20 and all(s["extracted_at"] for s in data["sources"])
    page.click("#refresh-file")
    expect(page.locator("#latest")).to_contain_text("16 %")
    expect(page.locator("#revision")).to_be_hidden()
    page.click("#compare-territory")
    expect(page.locator("#territorial-table")).to_be_visible()
    expect(page.locator("#revision")).to_be_hidden()
    assert not errors, errors
    browser.close()
    print("PASS: IPC, cobertura, filtros, cancelación, reintento, revisión, móvil y JSON")
