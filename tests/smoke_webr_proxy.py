"""Prueba opcional de Chromium de la demo webR con intermediario CORS.

Arranque previo:  mediaINE::run(mode = "webr", port = 8702, launch.browser = FALSE,
                                proxy_url = "https://proxy.example")
El intermediario se simula con el permiso CORS del Worker real; no hay red externa.
"""
import json
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
snapshots = json.loads((root / "snapshots.json").read_text(encoding="utf-8"))
spec = {s["code"]: s for e in catalog for s in e["series"]}
entry = {s["code"]: e for e in catalog for s in e["series"]}
url = os.getenv("MEDIAINE_WEBR_PROXY_URL", "http://127.0.0.1:8702/")
executable = os.getenv("MEDIAINE_CHROMIUM")
ORIGIN = re.match(r"https?://[^/]+", url).group(0)


def raw_payload(code, bump):
    s, rows = spec[code], []
    if code not in snapshots:
        # Serie sin copia local: datos sintéticos de la periodicidad del catálogo.
        freq = entry[code]["frequency"]
        for i in range(24):
            year, k = (2014 + i, 28) if freq == "anual" else (2021 + i // 4, 19 + i % 4) if freq == "trimestral" else (2025 + i // 12, 1 + i % 12)
            value = 14 + i * 0.1 + bump
            rows.append({"Anyo": year, "FK_Periodo": k, "Valor": int(value * 1000) if entry[code]["unit"] == "personas" else round(value, 2),
                         "Secreto": False, "FK_TipoDato": 1})
        return {"COD": code, "Nombre": s["name"] + " ", "FK_Unidad": s["unit_id"], "FK_Escala": s["scale_id"], "Data": rows}
    for p in snapshots[code]["points"]:
        year, _, rest = p["period"].partition("-")
        period = 28 if not rest else (18 + int(rest[1:]) if rest.startswith("T") else int(rest))
        rows.append({"Anyo": int(year), "FK_Periodo": period, "Valor": None if p["value"] is None else round(p["value"] + bump, 2),
                     "Secreto": False, "FK_TipoDato": p["status_code"]})
    return {"COD": code, "Nombre": s["name"] + " ", "FK_Unidad": s["unit_id"], "FK_Escala": s["scale_id"], "Data": rows}


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=executable, args=["--no-sandbox"])
    for width, mobile in ((390, True), (1253, False)):
        context = browser.new_context(viewport={"width": width, "height": 844}, is_mobile=mobile, has_touch=mobile)
        seen = []

        def proxy(route):
            request = route.request
            m = re.search(r"/DATOS_SERIE/([A-Z]+[0-9]+)\?nult=(\d+)$", request.url)
            seen.append(request.url)
            cors = {"Access-Control-Allow-Origin": ORIGIN}
            if request.method == "OPTIONS":
                route.fulfill(status=204, headers={**cors, "Access-Control-Allow-Methods": "GET"})
            elif not m or m.group(1) not in spec:
                route.fulfill(status=400, headers=cors, body="{}", content_type="application/json")
            else:
                route.fulfill(status=200, headers=cors, content_type="application/json; charset=utf-8",
                              body=json.dumps(raw_payload(m.group(1), 1.0)))

        context.route("https://proxy.example/**", proxy)
        context.route("https://servicios.ine.es/**", lambda r: r.abort("failed"))
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        page.wait_for_function("document.documentElement.dataset.webr === 'ready'", timeout=240000)
        expect(page.locator("#webr-note")).to_have_attribute("data-live", "si")
        expect(page.locator("#territory option[data-copy]")).to_have_count(0)
        expect(page.locator("#category label[data-sin-copia]")).to_have_count(0)
        # El aviso legal declara el intermediario.
        page.get_by_role("button", name="Licencia y condiciones de uso").click()
        expect(page.locator("#legal")).to_contain_text("intermediario propio")
        page.locator("#legal-close").click()

        # Serie sin copia local: con intermediario se consulta en directo y R la valida.
        page.fill("#search", "paro Murcia mujeres")
        page.locator(".catalog-option").first.click()
        expect(page.locator("#report:not([hidden]) #mode[data-mode=directo]")).to_be_visible(timeout=60000)
        assert any("/DATOS_SERIE/EPA" in u for u in seen), seen
        assert all(u.startswith("https://proxy.example/DATOS_SERIE/") for u in seen)
        # La procedencia que se muestra es la del INE, no la del intermediario.
        expect(page.locator('#source a[href^="https://servicios.ine.es/"]')).to_have_count(1)
        assert "proxy.example" not in page.locator("#source").inner_html()

        # Si el intermediario falla, vuelve a la copia fechada cuando existe.
        context.unroute("https://proxy.example/**")
        context.route("https://proxy.example/**", lambda r: r.abort("failed"))
        page.locator('#choices [data-code="IPC290750"]').click()
        page.click("#submit")
        expect(page.locator("#report:not([hidden]) #mode[data-mode=copia_local]")).to_be_visible(timeout=60000)
        expect(page.locator(".webr-card")).to_have_class(re.compile("is-done"), timeout=15000)

        # «?copias»: sin intermediario, con las marcas «sin copia» y sin llamadas externas.
        seen.clear()
        page.goto(url + "?copias")
        page.wait_for_function("document.documentElement.dataset.webr === 'ready'", timeout=240000)
        expect(page.locator("#webr-note")).to_have_attribute("data-live", "no")
        page.locator('#choices [data-code="EPA667825"]').click()
        assert "sin copia" in page.locator('#territory option[value="Murcia, Región de"]').inner_text()
        assert not seen
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print(f"PASS webR+proxy {width}px: directo por intermediario, procedencia oficial, respaldo y ?copias")
        context.close()
    browser.close()
