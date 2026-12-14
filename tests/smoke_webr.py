"""Prueba opcional de Chromium de la versión webR (R en el navegador).

Arranque previo, desde R:  mediaINE::run(mode = "webr", port = 8700, launch.browser = FALSE)
Variables: MEDIAINE_WEBR_URL (por defecto http://127.0.0.1:8700/), MEDIAINE_CHROMIUM.
La API del INE se simula: con permiso CORS, R valida la respuesta y la muestra en
directo; sin permiso CORS o sin red, la interfaz recurre a la copia local fechada.
"""
import http.server
import json
import os
import threading
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

def pick(page, name, value):
    """Elige una opción en los desplegables propios (el <select> nativo queda oculto)."""
    menu = page.locator(f"#{name}-menu")
    if not menu.get_attribute("open") and menu.get_attribute("open") != "":
        page.locator(f"#{name}-summary").click()
    page.locator(f'#{name}-list input[value="{value}"]').check()


root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
snapshots = json.loads((root / "snapshots.json").read_text(encoding="utf-8"))
spec = {s["code"]: s for e in catalog for s in e["series"]}
url = os.getenv("MEDIAINE_WEBR_URL", "http://127.0.0.1:8700/")
executable = os.getenv("MEDIAINE_CHROMIUM")


class Upstream(http.server.BaseHTTPRequestHandler):
    """Origen ajeno con o sin cabecera CORS, para comprobar la política real del navegador."""
    def do_GET(self):
        body = b'{"ok":true}'
        self.send_response(200)
        if self.path.startswith("/cors"):
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


upstream_server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Upstream)
threading.Thread(target=upstream_server.serve_forever, daemon=True).start()
other = f"http://127.0.0.1:{upstream_server.server_port}"


def raw_payload(code, bump=0.0):
    """Reconstruye la respuesta de DATOS_SERIE a partir de la copia local."""
    s, rows = spec[code], []
    for p in snapshots[code]["points"]:
        year, rest = p["period"].split("-", 1) if "-" in p["period"] else (p["period"], None)
        period = 28 if rest is None else (18 + int(rest[1:]) if rest.startswith("T") else int(rest))
        value = None if p["value"] is None else round(p["value"] + bump, 2)
        rows.append({"Anyo": int(year), "FK_Periodo": period, "Valor": value, "Secreto": False,
                     "FK_TipoDato": p["status_code"]})
    return {"COD": code, "Nombre": s["name"] + " ", "FK_Unidad": s["unit_id"], "FK_Escala": s["scale_id"], "Data": rows}


with sync_playwright() as pw:
    # La página reescrita por la prueba pierde su espacio de direcciones local; se desactiva
    # el bloqueo de acceso a la red local para que pueda seguir cargando webR desde 127.0.0.1.
    browser = pw.chromium.launch(executable_path=executable, args=[
        "--no-sandbox", "--disable-features=BlockInsecurePrivateNetworkRequests,LocalNetworkAccessChecks,PrivateNetworkAccessForWorkers"])
    for width, mobile in ((390, True), (1253, False)):
        context = browser.new_context(viewport={"width": width, "height": 844}, is_mobile=mobile, has_touch=mobile)
        mode = {"cors": True}
        upstream = []

        def ine(route):
            code = re.search(r"DATOS_SERIE/([A-Z]+[0-9]+)", route.request.url).group(1)
            upstream.append(code)
            headers = {"Access-Control-Allow-Origin": "*"} if mode["cors"] else {}
            route.fulfill(status=200, headers=headers, content_type="application/json",
                          body=json.dumps(raw_payload(code, bump=1.0)))

        context.route("https://servicios.ine.es/**", ine)

        def page_with_test_origin(route):
            # Solo para la prueba: la política de la página admite además el origen ajeno simulado.
            res = route.fetch()
            html = res.text().replace("connect-src 'self'", "connect-src 'self' " + other, 1)
            route.fulfill(response=res, body=html)

        context.route(url, page_with_test_origin)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        page.wait_for_function("document.documentElement.dataset.webr === 'ready'", timeout=240000)
        expect(page.locator(".choice")).to_have_count(9)
        expect(page.locator(".engine-chip")).to_contain_text("webR")
        expect(page.locator("footer.site-footer")).to_contain_text("Manuel Jesús Sánchez Franco")
        expect(page.locator("#report:not([hidden]) #mode[data-mode=copia_local]")).to_be_visible()

        # 1. Con CORS: R descarga, valida y la interfaz muestra la consulta en directo.
        page.click("#submit")
        expect(page.locator("#report:not([hidden]) #mode[data-mode=directo]")).to_be_visible(timeout=60000)
        assert upstream, "R no consultó la API del INE"
        first = snapshots[page.locator(".choice[aria-pressed=true]").get_attribute("data-code")]["points"][-1]["value"]
        assert f"{first + 1:,.0f}".replace(",", ".") in page.locator("#latest").inner_text()

        # 2. CORS real: R (download.file en webR) solo lee otros orígenes que lo autorizan.
        probe = """async url => await window.mediaINEWebR.evalRString(
            `tryCatch({ fetch_text("${url}"); "leido" }, error = function(e) class(e)[1])`)"""
        assert page.evaluate(probe, other + "/cors") == "leido"
        assert page.evaluate(probe, other + "/sin-cors") == "mediaINE_network_error"

        # 3. Si el INE no responde o no autoriza CORS, R devuelve 502 y se usa la copia local.
        mode["cors"] = False
        context.unroute("https://servicios.ine.es/**")
        context.route("https://servicios.ine.es/**", lambda route: (upstream.append("x"), route.abort("failed")))
        page.locator('#choices [data-code="IPC290750"]').click()
        page.click("#submit")
        expect(page.locator("#report:not([hidden]) #mode[data-mode=copia_local]")).to_be_visible(timeout=60000)
        expect(page.locator("#webr-note")).to_be_visible()
        expect(page.locator("#webr-note")).to_contain_text("mediaINE::run()")
        # Ningún aviso flotante tapa el formulario tras el fallo.
        page.wait_for_timeout(4000)
        expect(page.locator(".webr-card")).to_have_class(re.compile("is-done"))

        # Las opciones sin copia fechada se marcan de antemano.
        page.locator('#choices [data-code="EPA667825"]').click()
        assert page.locator("#territory option[data-copy=si]").count() == 2
        assert "sin copia" in page.locator('#territory option[value="Murcia, Región de"]').inner_text()
        expect(page.locator("#category label[data-sin-copia]")).to_have_count(0)
        pick(page, "territory", "Murcia, Región de")
        expect(page.locator("#category label[data-sin-copia]")).to_have_count(3)

        # 4. Serie sin copia local: error explícito, sin datos inventados.
        page.fill("#search", "paro Murcia mujeres")
        page.locator(".catalog-option").first.click()
        expect(page.locator("#status")).to_contain_text("INE", timeout=60000)
        expect(page.locator("#report")).to_be_hidden()

        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Desbordamiento horizontal"
        assert not errors, errors
        print(f"PASS webR {width}px: arranque de R, consulta validada en directo, copia local sin CORS y error sin copia")
        context.close()
    browser.close()
