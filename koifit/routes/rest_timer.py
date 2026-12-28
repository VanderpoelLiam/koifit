"""
Routes for the push notification at the end of a rest.
"""

from fastapi import APIRouter, Request

from koifit.models import StartRestRequest

router = APIRouter()


@router.post("/rest-timer", status_code=204)
async def start_rest(data: StartRestRequest, request: Request):
    """Push to this device when the rest is over."""
    request.app.state.rest_push.start(data.seconds, data.subscription.model_dump())


@router.delete("/rest-timer", status_code=204)
async def stop_rest(request: Request):
    """Cancel the push."""
    request.app.state.rest_push.stop()


@router.delete("/rest-timer/alerts", status_code=204)
async def silence_alerts(request: Request):
    """Stop repeating the alert once KoiFit is open."""
    request.app.state.rest_push.silence()
