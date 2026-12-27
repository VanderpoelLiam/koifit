# KoiFit

Self-hosted workout tracker for the phone, built with FastAPI and SQLite.

## Development

Needs [uv](https://docs.astral.sh/uv/) and [just](https://github.com/casey/just).

```shell
just install   # Install dependencies
just serve     # Run the app with reload on http://localhost:8000
just check     # Format and lint
```

The database is created and seeded from `koifit/db/sql` on first start, at `db.sqlite` or at `DB_PATH` if it is set. Later changes to `seed.sql` don't reach an existing database.

## Deployment

Every push to `main` publishes `ghcr.io/vanderpoelliam/koifit:latest`. Keep the database on a volume:

```shell
docker run -d -p 8000:8000 -v koifit-data:/data -e DB_PATH=/data/db.sqlite ghcr.io/vanderpoelliam/koifit:latest
```

To install it on an iPhone, open it in Safari and tap **Share**, then **Add to Home Screen**.

## To do

See [BACKLOG.md](BACKLOG.md).
