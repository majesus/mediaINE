"""Ayudas comunes de las pruebas de navegador para los desplegables propios de mediaINE."""


def open_menu(page, name):
    """Abre el desplegable `#<name>-menu` si está cerrado."""
    if page.locator(f"#{name}-menu").get_attribute("open") is None:
        page.locator(f"#{name}-summary").click()


def pick(page, name, value):
    """Elige una opción de un desplegable de opción única (periodo, modo de visualización)."""
    open_menu(page, name)
    page.locator(f'#{name}-list input[value="{value}"]').check()


def pick_territories(page, *values):
    """Deja marcados exactamente estos territorios (primero marca los nuevos, después desmarca el resto)."""
    open_menu(page, "territory")
    boxes = page.locator("#territory-list input")
    for value in values:
        box = page.locator(f'#territory-list input[value="{value}"]')
        if not box.is_checked():
            box.check()
    for i in range(boxes.count()):
        box = boxes.nth(i)
        if box.is_checked() and box.get_attribute("value") not in values:
            box.uncheck()
