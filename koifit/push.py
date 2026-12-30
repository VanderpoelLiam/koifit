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
# A push takes about this long to reach the phone
LEAD_SECONDS = 2


class RestPush:
    """Sends one push when the current rest ends."""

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

    def start(self, seconds, subscription):
        """Schedule the push, replacing the previous rest."""
        self.stop()
        self.task = asyncio.create_task(self._send_after(seconds, subscription))

    def stop(self):
        """Cancel the scheduled push, if any."""
        if self.task:
            self.task.cancel()
            self.task = None

    async def _send_after(self, seconds, subscription):
        await asyncio.sleep(max(0, seconds - LEAD_SECONDS))
        # Push services can briefly refuse a brand-new subscription
        for retry_delay in (1, 3, None):
            try:
                await self._send(subscription)
                return
            except Exception as error:
                logger.error("Rest push failed: %s", error)
            if retry_delay:
                await asyncio.sleep(retry_delay)

    async def _send(self, subscription):
        await webpush_async(
            subscription,
            data="rest-complete",
            headers={
                **self._auth_headers(subscription["endpoint"]),
                "Urgency": "high",
            },
            ttl=60,
            timeout=10,
        )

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
