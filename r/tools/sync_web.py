"""Copia la interfaz web y los datos de referencia de mediaINE al paquete de R.

La web (web/) es la única fuente de la interfaz: el paquete distribuye una copia
idéntica en inst/www para que CRAN pueda construirlo sin el resto del
repositorio. tests/test_r_package.py comprueba que ambas copias coinciden.
Uso: python r/tools/sync_web.py
"""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PKG = ROOT / "r" / "inst"
DATA = ("catalog.json", "presets.json", "snapshots.json")


def pairs():
    for path in sorted((ROOT / "web").rglob("*")):
        if path.is_file():
            yield path, PKG / "www" / path.relative_to(ROOT / "web")
    for name in DATA:
        yield ROOT / name, PKG / "extdata" / name


def main():
    shutil.rmtree(PKG / "www", ignore_errors=True)
    for src, dst in pairs():
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
    print(f"Copiados {sum(1 for _ in pairs())} archivos en {PKG.relative_to(ROOT)}.")


if __name__ == "__main__":
    main()
