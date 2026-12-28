"""
KoiFit Workout Tracker - FastAPI Application
"""

from contextlib import asynccontextmanager

import aiosqlite
from fastapi import FastAPI
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from koifit.db import ensure_database
from koifit.push import RestPush
from koifit.routes import (
    exercises_router,
    home_router,
    rest_timer_router,
    sessions_router,
)
from koifit.settings import get_db_path


class Assets(StaticFiles):
    """Static files the browser rechecks, or iOS keeps running old scripts."""

    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"
        return response


def create_app(db_path=None):
    """
    Build the FastAPI application with a configurable database path.
    """
    resolved_db_path = db_path or get_db_path()

    @asynccontextmanager
    async def lifespan(app):
        await ensure_database(resolved_db_path)
        # Create a single shared database connection for single-user app
        app.state.db = await aiosqlite.connect(str(resolved_db_path))
        app.state.db.row_factory = aiosqlite.Row
        app.state.rest_push = RestPush(resolved_db_path.with_name("vapid.pem"))
        yield
        app.state.rest_push.stop()
        await app.state.db.close()

    app = FastAPI(
        title="KoiFit Workout Tracker",
        description="Self-hosted workout tracking application",
        lifespan=lifespan,
    )

    app.mount("/assets", Assets(directory="app/assets"), name="assets")
    app.include_router(exercises_router)
    app.include_router(home_router)
    app.include_router(rest_timer_router)
    app.include_router(sessions_router)

    @app.get("/health")
    async def health():
        """Health check endpoint."""
        return {"status": "ok"}

    @app.get("/sw.js")
    async def service_worker():
        """Serve the service worker from the root so it covers every page."""
        return FileResponse("app/sw.js", headers={"Cache-Control": "no-cache"})

    @app.get("/favicon.ico")
    async def favicon():
        """Serve favicon."""
        return RedirectResponse(url="/assets/images/favicon.png", status_code=301)

    @app.get("/apple-touch-icon.png")
    async def apple_touch_icon():
        """Serve Apple touch icon."""
        return RedirectResponse(
            url="/assets/images/apple-touch-icon.png", status_code=301
        )

    @app.get("/apple-touch-icon-precomposed.png")
    async def apple_touch_icon_precomposed():
        """Serve Apple touch icon (precomposed)."""
        return RedirectResponse(
            url="/assets/images/apple-touch-icon.png", status_code=301
        )

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
