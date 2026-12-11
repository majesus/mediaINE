import os
import unittest
from unittest.mock import patch

from iniciar_local import HOST, local_server, main


class LocalStartupTests(unittest.TestCase):
    def test_binds_only_loopback_even_with_deployment_env(self):
        with patch.dict(os.environ, {"HOST": "0.0.0.0", "PORT": "42"}):
            with local_server() as http:
                self.assertEqual(http.server_address[0], HOST)
                self.assertGreater(http.server_port, 1024)

    def test_falls_back_to_free_port(self):
        with local_server() as first:
            with patch("iniciar_local.PREFERRED_PORT", first.server_port):
                with local_server() as second:
                    self.assertEqual(second.server_address[0], HOST)
                    self.assertNotEqual(second.server_port, first.server_port)

    def test_open_browser_with_actual_listening_port(self):
        with patch("iniciar_local.local_server") as factory, patch("iniciar_local.threading.Thread") as thread:
            http = factory.return_value.__enter__.return_value
            http.server_port = 8123
            self.assertEqual(main(), 0)
            self.assertEqual(thread.call_args.kwargs["args"], ("http://127.0.0.1:8123/",))
            thread.return_value.start.assert_called_once()
            http.serve_forever.assert_called_once()


if __name__ == "__main__":
    unittest.main()
