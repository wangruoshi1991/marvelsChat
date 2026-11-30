"""Exercise the private HTTP contract without using model weights."""
import io
import logging
import socket
from threading import Thread
import time
import unittest

import requests
import uvicorn

from clip_service import (
    MAX_JPEG_BYTES, MAX_TEXT_BODY_BYTES, MODEL_INFO, create_app, verify_artifact,
)


class FixtureEncoder:
    def image(self, content):
        assert content == b"fixture"
        return [1.0] + [0.0] * 511

    def text(self, text):
        assert text == "猫"
        return [0.0, 1.0] + [0.0] * 510


class ClipServiceTests(unittest.TestCase):
    def serving(self, loader):
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        self.addCleanup(listener.close)
        base = f"http://127.0.0.1:{listener.getsockname()[1]}/internal/clip/v1"
        server = uvicorn.Server(uvicorn.Config(
            create_app(loader), access_log=False, proxy_headers=False, log_level=logging.CRITICAL,
        ))
        thread = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 5)
        self.addCleanup(setattr, server, "should_exit", True)
        deadline = time.monotonic() + 5
        while not server.started and thread.is_alive() and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertTrue(server.started)
        session = requests.Session()
        session.trust_env = False
        self.addCleanup(session.close)
        return lambda method, path, **kwargs: session.request(method, base + path, timeout=5, **kwargs)

    def test_versioned_image_and_text_contract(self):
        call = self.serving(FixtureEncoder)
        ready = call("GET", "/ready")
        self.assertEqual(ready.json(), MODEL_INFO)
        self.assertEqual(ready.headers["Cache-Control"], "no-store")
        image = call("POST", "/embed/image", headers={"Content-Type": "image/jpeg"}, data=b"fixture")
        text = call("POST", "/embed/text", json={"text": " 猫 "})
        for reply, expected in ((image, FixtureEncoder().image(b"fixture")), (text, FixtureEncoder().text("猫"))):
            self.assertEqual(reply.status_code, 200)
            self.assertEqual(reply.json(), {**MODEL_INFO, "embedding": expected})

    def test_body_limits_and_local_request_boundary(self):
        call = self.serving(FixtureEncoder)
        self.assertEqual(call("GET", "/ready", headers={"Host": "public.example"}).status_code, 403)
        self.assertEqual(call("GET", "/ready", headers={"Origin": "http://localhost"}).status_code, 403)
        self.assertEqual(call("POST", "/embed/image", data=b"fixture").status_code, 415)
        self.assertEqual(call(
            "POST", "/embed/image", headers={"Content-Type": "image/jpeg"}, data=b"x" * (MAX_JPEG_BYTES + 1),
        ).status_code, 413)
        self.assertEqual(call(
            "POST", "/embed/text", headers={"Content-Type": "application/json"}, data=b"x" * (MAX_TEXT_BODY_BYTES + 1),
        ).status_code, 413)
        self.assertEqual(call("POST", "/embed/text", json={"text": " "}).status_code, 422)
        self.assertEqual(call("POST", "/embed/text", json={"text": "猫", "unknown": "x"}).status_code, 422)
        self.assertEqual(call("POST", "/embed/text", json={"text": 42}).status_code, 422)
        self.assertEqual(call("GET", "/photos").status_code, 404)

    def test_unavailable_model_and_changed_artifact_fail_closed(self):
        def bad_loader():
            raise RuntimeError("fixture")

        with self.assertLogs("clip_service", level="ERROR"):
            call = self.serving(bad_loader)
        self.assertEqual(call("GET", "/ready").status_code, 503)
        self.assertEqual(call("POST", "/embed/text", json={"text": "猫"}).status_code, 503)
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            verify_artifact("pytorch_model.bin", io.BytesIO(b"changed"))


if __name__ == "__main__":
    unittest.main()
