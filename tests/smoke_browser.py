"""Prueba opcional de Chromium: python tests/smoke_browser.py con mediaINE en puerto 8000."""
import json
import os
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
samples = json.loads((root / "snapshots.json").read_text(encoding="utf-8"))
url = os.getenv("MEDIAINE_URL", "http://127.0.0.1:8000")
executable = os.getenv("MEDIAINE_CHROMIUM")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=executable, args=["--no-sandbox"])
    for width in (1253, 390):
        page = browser.new_page(viewport={"width": width, "height": 900}, accept_downloads=True)
        queries = []
        errors = []
        queued = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        def response(route, code, n):
            base = samples[code]
            route.fulfill(json={**base, "requested_periods": n, "points": base["points"][-n:]})
        def serve(route):
            q = parse_qs(urlsplit(route.request.url).query)
            code, n = q["code"][0], int(q["n"][0])
            queries.append((code,n))
            if n == 4:
                route.fulfill(status=502, json={"error":"El INE no está disponible."})
                return
            if n == 24:
                queued.append((route, code, n))
                return
            response(route, code, n)
        page.route("**/api/series?*", serve)
        page.goto(url)
        expect(page.locator(".choice")).to_have_count(9)
        a = page.locator(".choice")
        boxes = [x.bounding_box() for x in a.all()]
        assert len({round(b["x"]) for b in boxes}) == (3 if width == 1253 else 1)
        assert len({round(b["y"]) for b in boxes}) == (3 if width == 1253 else 9)
        assert page.locator("#mode").text_content() == "INE · Copia local"
        assert not queries
        expect(page.locator("#territory option")).to_have_count(20)
        expect(page.locator("#category option")).to_have_count(3)
        page.locator('[data-id="ipc-general"]').click()
        expect(page.locator("#category-label")).to_have_text("Grupo del IPC")
        expect(page.locator("#category option")).to_have_count(14)
        expect(page.locator("#territory")).to_be_disabled()
        assert not queries
        page.locator("#search").fill("España")
        assert a.count() == 8
        page.locator("#search").fill("tasa de paro")
        assert a.count() == 3
        page.locator("#search").fill("Andalucia")
        assert a.count() == 1
        a.first.click()
        assert "Andalucía" in page.locator("#scope").text_content()
        assert page.locator("#mode").text_content() == "INE · Copia local"
        assert queries == []
        # Elegir otra tarjeta no consulta al INE. Cambiar territorio y periodo sí.
        page.locator("#territory").select_option("España")
        expect(page.locator("#report:not([hidden]) #mode[data-mode=directo]")).to_be_visible()
        assert queries == [("EPA667825",12)]
        assert "España" in page.locator("#scope").text_content()
        page.locator("#category").select_option("Mujeres")
        expect(page.locator("#report:not([hidden]) #scope")).to_contain_text("Mujeres")
        assert queries[-1] == ("EPA667687",12)
        page.locator("#count").select_option("8")
        expect(page.locator("#rows tr")).to_have_count(8)
        assert queries[-1] == ("EPA667687",8)
        with page.expect_download() as downloaded:
            page.locator("#json").click()
        payload = json.loads(Path(downloaded.value.path()).read_text())
        assert payload["source_mode"] == "directo" and payload["series"] == "EPA667687"
        # Una actualización manual conserva los filtros y no es condición para mostrar resultados.
        with page.expect_response(lambda r: "/api/series?" in r.url):
            page.locator("#submit").click()
        expect(page.locator("#report")).to_be_visible()
        assert queries[-2:] == [("EPA667687",8),("EPA667687",8)]
        page.locator("#count").select_option("4")
        expect(page.locator("#report:not([hidden]) #mode[data-mode=copia_local]")).to_be_visible()
        assert queries[-1] == ("EPA667687",4)
        assert "Se muestra la copia local" in page.locator("#status").text_content()
        assert page.locator("#rows tr").count() == 4
        page.locator("#count").select_option("24")
        expect(page.locator("#progress")).to_be_visible()
        expect(page.locator("#phase")).to_contain_text("Consultando")
        expect(page.locator("#progress progress")).to_be_visible()
        expect(page.locator("#elapsed")).not_to_have_text("0 s", timeout=2500)
        assert len(queued) == 1
        response(*queued.pop())
        expect(page.locator("#progress")).to_be_hidden()
        expect(page.locator("#report:not([hidden]) #mode[data-mode=directo]")).to_be_visible()
        assert queries[-1] == ("EPA667687",24)
        assert not errors, errors
        print(f"PASS {width}px: 9 tarjetas, filtros locales, copias, actualización y exportación")
        page.close()
    browser.close()
