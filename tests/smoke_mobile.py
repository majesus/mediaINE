"""Prueba opcional de Chromium de la versión móvil: python tests/smoke_mobile.py con mediaINE en el puerto 8000.

Comprueba la lectura del gráfico (compacta, sin contorno de foco al tocar y sin tapar
el punto consultado), la cabecera fija y la navegación inferior en 360 y 390 px.
"""
import os

from playwright.sync_api import expect, sync_playwright

url = os.getenv("MEDIAINE_URL", "http://127.0.0.1:8000")
executable = os.getenv("MEDIAINE_CHROMIUM")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=executable, args=["--no-sandbox"])
    for width in (360, 390):
        context = browser.new_context(viewport={"width": width, "height": 800}, is_mobile=True, has_touch=True, device_scale_factor=2)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        expect(page.locator(".choice")).to_have_count(9)
        for code in ("EPA667825", "IPC290750"):
            page.locator(f'#choices [data-code="{code}"]').click()
            expect(page.locator("#figure")).to_be_visible()
            hits = page.locator(".chart-hit")
            for index in (0, hits.count() - 1, hits.count() // 2):
                hit = hits.nth(index)
                hit.scroll_into_view_if_needed()
                hit.tap()
                tip = page.locator(".chart-tip")
                expect(tip).to_be_visible()
                plot = page.locator("#plot svg").bounding_box()
                box = tip.bounding_box()
                assert box["width"] <= plot["width"] * 0.6, (box, plot)
                assert box["x"] >= plot["x"] and box["x"] + box["width"] <= plot["x"] + plot["width"]
                assert page.evaluate("getComputedStyle(document.activeElement).outlineStyle") == "none"
                # El punto consultado queda fuera de la tarjeta.
                for mark in page.locator(".chart-marks circle").all():
                    m = mark.bounding_box()
                    cx, cy = m["x"] + m["width"] / 2, m["y"] + m["height"] / 2
                    assert not (box["x"] <= cx <= box["x"] + box["width"] and box["y"] <= cy <= box["y"] + box["height"]), (m, box)
        bar = page.locator(".masthead")
        page.mouse.wheel(0, 900)
        page.wait_for_timeout(300)
        expect(bar).to_have_class("masthead is-stuck")
        assert page.evaluate("parseFloat(getComputedStyle(document.querySelector('.masthead')).borderBottomWidth)") <= 1
        nav = page.locator(".mnav a")
        expect(nav).to_have_count(3)
        for link in nav.all():
            b = link.bounding_box()
            assert b["height"] >= 48 and b["width"] >= 96, b
        nav.nth(1).tap()
        page.wait_for_timeout(700)
        expect(nav.nth(1)).to_have_attribute("aria-current", "step")
        top = page.locator("#filters").bounding_box()["y"]
        assert top >= bar.bounding_box()["height"] - 1, "El título queda bajo la cabecera fija"
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print(f"PASS móvil {width}px: lectura del gráfico, cabecera fija y navegación inferior")
        context.close()
    browser.close()
