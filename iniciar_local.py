"""Arranque local de mediaINE. Nunca escucha fuera de este equipo."""
import errno
import threading
import webbrowser
from wsgiref.simple_server import make_server

from server import ThreadedServer, app

HOST = "127.0.0.1"
PREFERRED_PORT = 8000


def local_server():
    try:
        return make_server(HOST, PREFERRED_PORT, app, server_class=ThreadedServer)
    except OSError as error:
        if error.errno != errno.EADDRINUSE and getattr(error, "winerror", None) != 10048:
            raise
        return make_server(HOST, 0, app, server_class=ThreadedServer)


def open_page(url):
    try:
        if webbrowser.open(url):
            return
    except (OSError, webbrowser.Error):
        pass
    print(f"No se pudo abrir el navegador automáticamente. Abre {url}", flush=True)


def main():
    try:
        with local_server() as http:
            url = f"http://{HOST}:{http.server_port}/"
            print(f"mediaINE: {url}", flush=True)
            print("Deja esta ventana abierta mientras usas mediaINE. Para salir, pulsa Ctrl+C.", flush=True)
            threading.Thread(target=open_page, args=(url,), daemon=True).start()
            http.serve_forever()
    except KeyboardInterrupt:
        return 0
    except OSError as error:
        print(f"No se pudo iniciar mediaINE: {error}", flush=True)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
