"""
Web push for the end of a rest, since iOS suspends the app in the background.
"""

import asyncio
import logging
import time
from urllib.parse import urlsplit

from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid02, b64urlencode
from pywebpush import webpush_async

logger = logging.getLogger("uvicorn.error")

TOKEN_SECONDS = 12 * 60 * 60
ALERTS = 6
ALERT_INTERVAL = 5


class RestPush:
    """Repeats a push when the current rest ends, until silenced."""

    def __init__(self, key_path):
        # Creates the key on first run
        self.vapid = Vapid02.from_file(str(key_path))
        self.public_key = b64urlencode(
            self.vapid.public_key.public_bytes(
                serialization.Encoding.X962,
                serialization.PublicFormat.UncompressedPoint,
            )
        )
        self.tokens = {}
        self.task = None
        self.alerting = False

    def start(self, seconds, subscription):
        """Schedule the push, replacing the previous rest."""
        self.stop()
        self.task = asyncio.create_task(self._alert_after(seconds, subscription))

    def stop(self):
        """Cancel the rest and its alerts, if any."""
        self.alerting = False
        if self.task:
            self.task.cancel()
            self.task = None

    def silence(self):
        """Stop repeating, but leave a rest that is still running alone."""
        if self.alerting:
            self.stop()

    async def _alert_after(self, seconds, subscription):
        await asyncio.sleep(seconds)
        self.alerting = True
        for alert in range(ALERTS):
            if alert:
                await asyncio.sleep(ALERT_INTERVAL)
            # Late repeats expire, so they don't pile up on an offline phone
            ttl = ALERT_INTERVAL if alert else 60
            try:
                await webpush_async(
                    subscription,
                    data="rest-complete",
                    headers={
                        **self._auth_headers(subscription["endpoint"]),
                        "Urgency": "high",
                    },
                    ttl=ttl,
                    timeout=10,
                )
            except Exception as error:
                logger.error("Rest push failed: %s", error)

    def _auth_headers(self, endpoint):
        # Apple rejects tokens refreshed more than once an hour
        url = urlsplit(endpoint)
        audience = f"{url.scheme}://{url.netloc}"
        headers, expires = self.tokens.get(audience, (None, 0))
        if expires < time.time() + 60:
            expires = int(time.time()) + TOKEN_SECONDS
            headers = self.vapid.sign(
                {"aud": audience, "exp": expires, "sub": "mailto:koifit@example.com"}
            )
            self.tokens[audience] = (headers, expires)
        return headers
