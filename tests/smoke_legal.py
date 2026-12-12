"""Prueba opcional de Chromium del pie y del modal legal: python tests/smoke_legal.py con mediaINE en puerto 8000."""
import os

from playwright.sync_api import expect, sync_playwright

url = os.getenv("MEDIAINE_URL", "http://127.0.0.1:8000")
executable = os.getenv("MEDIAINE_CHROMIUM")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=executable, args=["--no-sandbox"])
    for width in (1253, 390):
        page = browser.new_page(viewport={"width": width, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        footer = page.locator("footer.site-footer")
        expect(footer).to_contain_text("Manuel Jesús Sánchez Franco")
        expect(footer).to_contain_text("inteligencia artificial en tareas de edición de texto y programación")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Desbordamiento horizontal"
        opener = page.get_by_role("button", name="Licencia y condiciones de uso")
        box = opener.bounding_box()
        assert box["height"] >= 24 and box["width"] >= 24, box
        dialog = page.get_by_role("dialog", name="Licencia y condiciones de uso")
        expect(dialog).to_be_hidden()
        opener.click()
        expect(dialog).to_be_visible()
        expect(dialog).to_have_attribute("aria-modal", "true")
        expect(page.locator("#legal-close")).to_be_focused()
        for text in ["CC BY 4.0", "incluso con fines comerciales", "«Fuente: Sitio web del INE»",
                     "«Elaboración propia con datos extraídos del sitio web del INE»", "no la patrocina ni la respalda",
                     "logotipos", "Los datos de terceros", "no garantiza que la información esté libre de errores"]:
            expect(dialog).to_contain_text(text)
        assert page.evaluate("getComputedStyle(document.documentElement).overflow") == "hidden"
        modal_box = dialog.bounding_box()
        assert modal_box["x"] >= 0 and modal_box["x"] + modal_box["width"] <= width, modal_box
        # Foco atrapado: Tab desde el último elemento vuelve al primero, Mayús+Tab desde el primero va al último.
        last = page.locator("#legal a").last
        last.focus()
        page.keyboard.press("Tab")
        expect(page.locator("#legal-close")).to_be_focused()
        page.keyboard.press("Shift+Tab")
        expect(last).to_be_focused()
        for _ in range(6):
            page.keyboard.press("Tab")
            assert page.evaluate("document.getElementById('legal').contains(document.activeElement)")
        page.keyboard.press("Escape")
        expect(dialog).to_be_hidden()
        expect(opener).to_be_focused()
        assert page.evaluate("getComputedStyle(document.documentElement).overflow") != "hidden"
        opener.press("Enter")
        expect(dialog).to_be_visible()
        page.locator("#legal-close").click()
        expect(dialog).to_be_hidden()
        opener.click()
        page.mouse.click(3, 3)
        expect(dialog).to_be_hidden()
        page.emulate_media(media="print")
        expect(footer).to_be_visible()
        expect(opener).to_be_hidden()
        page.emulate_media(media="screen")
        assert not errors, errors
        print(f"PASS {width}px: pie, modal accesible, foco atrapado, Esc y estilos de impresión")
        page.close()
    browser.close()
