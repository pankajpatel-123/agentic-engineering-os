import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import relay


class RelayTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "query"
        self.request = self.root / "request"
        self.reply = self.root / "reply"
        self.enterContext(patch.object(relay, "paths", return_value=(self.root, self.request, self.reply)))
        self.enterContext(patch.object(relay.sys, "argv", ["relay.py", "exchange", "query"]))
        self.clock = self.enterContext(patch.object(relay, "time"))
        self.slot = relay.threading.BoundedSemaphore(1)
        self.enterContext(patch.object(relay, "SLOT", self.slot))
        self.handler = Mock()
        self.handler.connection.recv.side_effect = BlockingIOError

    def test_delayed_client_can_claim_after_twenty_seconds(self):
        self.clock.monotonic.side_effect = [0, 35, 35, 36]

        def respond(_):
            (self.root / "claimed").touch()
            self.reply.write_text(json.dumps({"answer": "ok"}))

        self.clock.sleep.side_effect = respond
        self.assertEqual(relay.dispatch(self.handler, "query", "input"), {"answer": "ok"})
        self.assertFalse(self.root.exists())

    def test_unclaimed_request_expires_and_releases_slot(self):
        self.clock.monotonic.side_effect = [0, 61, 61]
        result = relay.dispatch(self.handler, "query", "input")
        self.assertIn("timed out", result["error"])
        self.assertFalse(self.root.exists())
        self.handler.connection.setblocking.assert_called_with(True)
        self.assertTrue(self.slot.acquire(blocking=False))

    def test_delayed_request_and_exclusive_claim(self):
        self.clock.monotonic.side_effect = [0, 25, 26]

        def publish(_):
            self.root.mkdir()
            self.request.write_text("input")

        self.clock.sleep.side_effect = publish
        with patch.object(relay.sys, "stdin") as stdin, patch.object(relay.sys, "stdout", io.StringIO()) as stdout:
            stdin.buffer.readline.return_value = b'{"answer":"ok"}'
            relay.exchange()
            self.assertEqual(stdout.getvalue().strip(), "input")
            self.assertEqual(json.loads(self.reply.read_bytes()), {"answer": "ok"})
            with self.assertRaisesRegex(SystemExit, "already claimed"):
                relay.exchange()

    def test_missing_request_does_not_create_claim(self):
        self.clock.monotonic.side_effect = [0, 61]
        with self.assertRaisesRegex(SystemExit, "timed out"):
            relay.exchange()
        self.assertFalse(self.root.exists())

    def test_cancellation_before_claim_is_not_retried(self):
        self.root.mkdir()
        self.request.write_text("input")
        self.clock.monotonic.return_value = 0
        with (
            patch.object(Path, "touch", side_effect=FileNotFoundError),
            self.assertRaisesRegex(SystemExit, "cancelled"),
        ):
            relay.exchange()

    def test_disconnect_cleans_up(self):
        self.clock.monotonic.side_effect = [0, 1, 1]
        self.handler.connection.recv.side_effect = None
        self.handler.connection.recv.return_value = b""
        self.assertEqual(relay.dispatch(self.handler, "query", "input"), {"error": "Query cancelled"})
        self.assertFalse(self.root.exists())
