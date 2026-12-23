"""Petit serveur pour essayer le site chez soi : python3 -m outils.servir, puis http://localhost:8137"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"


class SansCache(SimpleHTTPRequestHandler):
    """Demande au navigateur de toujours revérifier les fichiers, pour voir ses changements tout de suite."""
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".webmanifest": "application/manifest+json", ".webp": "image/webp", ".js": "text/javascript"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, modele, *infos):
        if infos and str(infos[-2]) not in ("200", "304"):
            super().log_message(modele, *infos)


class Serveur(ThreadingHTTPServer):
    request_queue_size = 128  # la page demande une vingtaine de fichiers d'un coup, la file par défaut (5) en refusait


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8137
    print(f"Orbitarium : http://localhost:{port}", flush=True)
    Serveur(("127.0.0.1", port), partial(SansCache, directory=str(WEB))).serve_forever()
