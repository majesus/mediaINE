"""Prueba opcional de Chromium: python tests/smoke_browser.py con mediaINE en puerto 8000."""
import json
import os
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

def open_menu(page, name):
    menu = page.locator(f"#{name}-menu")
    if menu.get_attribute("open") is None:
        page.locator(f"#{name}-summary").click()


def pick(page, name, value):
    """Elige una opción en los desplegables propios (el <select> nativo queda oculto)."""
    open_menu(page, name)
    page.locator(f'#{name}-list input[value="{value}"]').check()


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
            if n == 4 or code not in samples:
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
        expect(page.locator("#descriptive-title")).to_have_text("Cambios y brechas")
        expect(page.locator("#descriptive-caption")).to_contain_text("Mismo trimestre")
        expect(page.locator("#descriptive-warning")).to_contain_text("no definitivo")
        assert not queries
        expect(page.locator("#territory option")).to_have_count(20)
        expect(page.locator("#category input")).to_have_count(3)
        page.locator('[data-id="ipc-general"]').click()
        expect(page.locator("#category-label")).to_have_text("Grupo del IPC")
        expect(page.locator("#category input")).to_have_count(14)
        expect(page.locator("#territory")).to_be_disabled()
        assert not queries
        search=page.locator("#search")
        expect(page.locator("#available-count")).to_have_text("148 series")
        page.locator("#browse-catalog").click()
        expect(page.get_by_role("option").and_(page.locator(".catalog-option"))).to_have_count(148)
        search.press("Escape")
        expect(page.locator("#catalog-options")).to_be_hidden()
        search.fill("España")
        expect(page.locator(".catalog-option")).to_have_count(34)
        assert a.count()==9
        search.fill("tasa de paro")
        expect(page.locator(".catalog-option")).to_have_count(60)
        search.fill("paro Andalucia")
        expect(page.locator(".catalog-option")).to_have_count(3)
        expect(page.locator(".catalog-option").first).to_contain_text("Media anual")
        search.fill("paro trimestral")
        expect(page.locator("#matches")).to_contain_text("No hay coincidencias")
        expect(page.locator("#catalog-options")).to_be_hidden()
        search.fill("precio de la vivienda")
        expect(page.locator("#matches")).to_contain_text("No hay coincidencias")
        search.fill("IPC vivienda")
        expect(page.locator(".catalog-option")).to_have_count(2)
        search.fill("paro andalucia mujeres")
        expect(page.locator(".catalog-option")).to_have_count(1)
        search.press("ArrowDown")
        expect(search).to_have_attribute("aria-activedescendant","catalog-option-0")
        search.press("Enter")
        expect(page.locator("#scope")).to_contain_text("Andalucía · Mujeres")
        expect(page.locator("#mode")).to_have_text("INE · Copia local")
        assert queries == []
        search.fill("población murcia mujeres")
        expect(page.locator(".catalog-option")).to_have_count(1)
        code=page.locator(".catalog-option").get_attribute("data-code")
        with page.expect_request(lambda r: "/api/series?" in r.url) as live:
            page.locator(".catalog-option").click()
        assert code in live.value.url
        expect(page.locator("#territory")).to_have_value("Murcia, Región de")
        expect(page.locator("#category-summary")).to_contain_text("Mujeres")
        expect(page.locator("#status")).to_contain_text("El INE no está disponible.")
        page.locator('[data-id="paro-andalucia"]').click()
        queries.clear()
        assert "Andalucía" in page.locator("#scope").text_content()
        assert page.locator("#mode").text_content() == "INE · Copia local"
        assert queries == []
        # Elegir otra tarjeta no consulta al INE. Cambiar territorio y periodo sí.
        pick(page, "territory", "España")
        expect(page.locator("#report:not([hidden]) #mode[data-mode=directo]")).to_be_visible()
        assert queries == [("EPA667825",12)]
        assert "España" in page.locator("#scope").text_content()
        page.locator("#category-summary").click()
        page.get_by_role("checkbox", name="Mujeres", exact=True).check()
        page.get_by_role("checkbox", name="Ambos sexos", exact=True).uncheck()
        expect(page.locator("#report:not([hidden]) #scope")).to_contain_text("Mujeres")
        assert ("EPA667687",12) in queries
        pick(page, "count", "8")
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
        pick(page, "count", "4")
        expect(page.locator("#report:not([hidden]) #mode[data-mode=copia_local]")).to_be_visible()
        assert queries[-1] == ("EPA667687",4)
        assert "Se muestra la copia local" in page.locator("#status").text_content()
        assert page.locator("#rows tr").count() == 4
        pick(page, "count", "24")
        expect(page.locator("#progress")).to_be_visible()
        expect(page.locator("#phase")).to_contain_text("Consultando")
        expect(page.locator("#progress progress")).to_be_visible()
        expect(page.locator("#elapsed")).not_to_have_text("0 s", timeout=2500)
        assert len(queued) == 1
        response(*queued.pop())
        expect(page.locator("#progress")).to_be_hidden()
        expect(page.locator("#report:not([hidden]) #mode[data-mode=directo]")).to_be_visible()
        assert queries[-1] == ("EPA667687",24)
        open_menu(page, "category")
        page.get_by_role("checkbox", name="Hombres", exact=True).check()
        expect(page.locator("#view-mode")).to_be_visible()
        assert page.locator("#display-mode").input_value() == "series"
        pick(page, "count", "12")
        expect(page.locator("#plot path[data-curve]")).to_have_count(2)
        expect(page.locator("#descriptive-summary")).to_contain_text("2,63 puntos mayor")
        expect(page.locator("#descriptive-rows tr")).to_have_count(3)
        assert all(" C " in p.get_attribute("d") for p in page.locator("#plot path[data-curve]").all())
        expect(page.locator("#rows tr")).to_have_count(24)
        expect(page.locator("#source")).to_contain_text("EPA667963")
        expect(page.locator("#source")).to_contain_text("EPA667687")
        hit = page.locator(".chart-hit").last
        if width == 1253:
            hit.hover()
        else:
            hit.click()
        expect(page.locator(".chart-tip")).to_be_visible()
        expect(page.locator(".chart-tip")).to_contain_text("9,26 %")
        expect(page.locator(".chart-tip")).to_contain_text("11,89 %")
        page.locator(".chart-hit").first.focus()
        page.keyboard.press("End")
        expect(hit).to_be_focused()
        page.keyboard.press("Escape")
        expect(page.locator(".chart-tip")).to_be_hidden()
        with page.expect_download() as downloaded:
            page.locator("#svg-download").click()
        from xml.etree import ElementTree
        figure=ElementTree.parse(downloaded.value.path()).getroot()
        assert figure.attrib["width"] == "960"
        assert len(figure.findall(".//{*}path")) == 2
        assert "Tabla 72988" in "".join(figure.itertext())
        assert not figure.findall(".//*[@tabindex]")
        with page.expect_download() as downloaded:
            page.locator("#json").click()
        payload=json.loads(Path(downloaded.value.path()).read_text())
        assert {s["series"] for s in payload["series"]} == {"EPA667963","EPA667687"}
        assert payload["descriptive_analysis"]["gap"]["current"]["value"] == 2.63
        pick(page, "display-mode", "total")
        expect(page.locator("#scope")).to_contain_text("Ambos sexos")
        expect(page.locator("#latest")).to_contain_text("10,5 %")
        expect(page.locator("#source")).to_contain_text("No se promedian")
        expect(page.locator("#descriptive-rows tr")).to_have_count(1)
        assert queries[-1] == ("EPA667825",12)
        pick(page, "display-mode", "series")
        pick(page, "count", "4")
        expect(page.locator("#mode")).to_have_text("INE · Copia local")
        expect(page.locator("#rows tr")).to_have_count(8)
        open_menu(page, "category")
        page.get_by_role("checkbox", name="Hombres", exact=True).uncheck()
        page.get_by_role("checkbox", name="Mujeres", exact=True).uncheck()
        expect(page.locator("#status")).to_contain_text("Marca al menos")
        expect(page.locator("#submit")).to_be_disabled()
        expect(page.locator("#report")).to_be_hidden()
        page.locator("#search").fill("")
        page.locator('[data-id="ipc-general"]').click()
        assert not page.locator("#view-mode").is_visible()
        page.locator("#category-summary").click()
        for label in ["Sanidad","Transporte","Enseñanza"]:
            page.get_by_role("checkbox", name=label, exact=True).check()
        expect(page.get_by_role("checkbox", name="Vestido y calzado", exact=True)).to_be_disabled()
        assert not page.locator("#view-mode").is_visible()
        expect(page.locator("#status")).to_contain_text("No se muestra una comparación incompleta")
        expect(page.locator("#report")).to_be_hidden()
        assert not errors, errors
        print(f"PASS {width}px: 9 tarjetas, filtros locales, copias, actualización y exportación")
        page.close()
    browser.close()
