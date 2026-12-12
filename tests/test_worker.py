"""Ejecuta las pruebas del Worker CORS con Node (se omite si Node no está instalado)."""
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which("node"), "Node no está instalado")
class WorkerTests(unittest.TestCase):
    def test_worker(self):
        done = subprocess.run(["node", str(ROOT / "tests" / "test_worker.mjs")], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("PASS", done.stdout)


if __name__ == "__main__":
    unittest.main()
