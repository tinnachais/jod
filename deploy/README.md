# jod.guru demo deployment

Synthetic data with dev sign-in turned on (`JOD_DEMO_MODE=yes`). **Not for real operators or partners**: anyone can sign in as any seeded dev user, including `dev-admin`. The whole portal is therefore behind an HTTP Basic gate (`JOD_PORTAL_BASIC_AUTH`, user `jod`, see `apps/operator/proxy.ts`); the API under `/v1` stays public for the mobile app.

Server: `pss-hostatom-003` (Windows Server 2022, Docker Desktop with Linux containers, IIS/Plesk). The code lives in `C:\jod`.

| Piece | Where |
|---|---|
| PostGIS | container `jod-db-1`, volume `jod_jod-db` (not published to the host) |
| API | container `jod-api-1` → `127.0.0.1:4410` → `https://jod.guru/v1/*` |
| Operator portal | container `jod-operator-1` → `127.0.0.1:4411` → `https://jod.guru/` |
| Synthetic feed | container `jod-feed-1`, posts availability every 30 s (keeps counts live) |
| IIS rewrite | `deploy/web.config` copied to `C:\Inetpub\vhosts\jod.guru\httpdocs\web.config` |

`C:\jod\deploy\.env` (server only) holds `JOD_DB_PASSWORD`, `DEV_AUTH_SECRET`, `JOD_DEV_CONNECT_SECRET` and `JOD_PORTAL_BASIC_AUTH` (`user:password`).

Redeploy (after copying the source to `C:\jod`):

```powershell
cd C:\jod\deploy
docker compose build
docker compose up -d
docker compose run --rm api node -r @swc-node/register scripts/migrate.ts
```

Seed or reset the synthetic data. This **wipes** all Phase 1 tables:

```powershell
docker compose run --rm api node -r @swc-node/register scripts/seed.ts
```
