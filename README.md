# KoiFit

Self-hosted workout tracker.

## Development

Needs [uv](https://docs.astral.sh/uv/) and [just](https://github.com/casey/just).

```shell
just install   # Install dependencies
just serve     # Run the app with reload on http://localhost:8000
just check     # Format and lint
```

## Deployment

Every push to `main` publishes `ghcr.io/vanderpoelliam/koifit:latest`. Keep the database on a volume:

```shell
docker run -d -p 8000:8000 -v koifit-data:/data -e DB_PATH=/data/db.sqlite ghcr.io/vanderpoelliam/koifit:latest
```

## PWA & iOS Timer Notifications

KoiFit works as a Progressive Web App (PWA) with background timer notifications on iOS.

### Installation (iOS)

1. Open KoiFit in your browser
2. Tap the **Share** button
3. Scroll down and tap **"Add to Home Screen"**
4. Tap **"Add"**
5. Open KoiFit from your home screen
6. **Allow notifications** when prompted

Once installed, rest timer notifications will work even when you switch to other apps.
