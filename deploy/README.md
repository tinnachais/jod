# jod.guru demo deployment

Synthetic seed data. Operators sign in at `/operator` with PSS ID (client `jod-operator`, see `pssid-register-jod-operator.cjs`); dev sign-in is off and the seeded `dev-*` users can no longer sign in. A new PSS ID account gets no rights until someone grants it a role (`org_members`; platform roles live in org `00000000-0000-4000-8000-000000000002`). PSS ID ID tokens last 1 hour, after which the portal asks to sign in again. The public website and the API under `/v1` are open.

Server: `pss-hostatom-003` (Windows Server 2022, Docker Desktop with Linux containers, IIS/Plesk). The code lives in `C:\jod`.

| Piece | Where |
|---|---|
| PostGIS | container `jod-db-1`, volume `jod_jod-db` (not published to the host) |
| API | container `jod-api-1` → `127.0.0.1:4410` → `https://jod.guru/v1/*` |
| Public website | container `jod-web-1` (apps/web) → `127.0.0.1:4412` → `https://jod.guru/` |
| Operator portal | container `jod-operator-1` → `127.0.0.1:4411` → `https://jod.guru/operator/` (PSS ID sign-in) |
| Synthetic feed | container `jod-feed-1`, posts availability every 30 s (keeps counts live) |
| IIS rewrite | `deploy/web.config` copied to `C:\Inetpub\vhosts\jod.guru\httpdocs\web.config` |

`C:\jod\deploy\.env` (server only) holds `JOD_DB_PASSWORD` and `JOD_DEV_CONNECT_SECRET` (synthetic feed). `DEV_AUTH_SECRET` and `JOD_PORTAL_BASIC_AUTH` may still be there from the demo phase; nothing reads them.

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
