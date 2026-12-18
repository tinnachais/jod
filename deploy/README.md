# jod.guru demo deployment

Synthetic seed data. Operators sign in at `/operator` with **LINE** into JOD's own accounts (docs/DECISIONS.md D20); JOD has no PSS ID dependency. Dev sign-in is off and the seeded `dev-*` users cannot sign in. A new account gets no rights until someone grants it a role (`org_members`; platform roles live in org `00000000-0000-4000-8000-000000000002`). Sessions last 12 hours. The public website and the API under `/v1` are open.

Server: `pss-hostatom-003` (Windows Server 2022, Docker Desktop with Linux containers, IIS/Plesk). The code lives in `C:\jod`.

| Piece | Where |
|---|---|
| PostGIS | container `jod-db-1`, volume `jod_jod-db` (not published to the host) |
| API | container `jod-api-1` → `127.0.0.1:4410` → `https://jod.guru/v1/*` |
| Public website | container `jod-web-1` (apps/web) → `127.0.0.1:4412` → `https://jod.guru/` |
| Operator portal | container `jod-operator-1` → `127.0.0.1:4411` → `https://jod.guru/operator/` (LINE sign-in) |
| Synthetic feed | container `jod-feed-1`, posts availability every 30 s (keeps counts live) |
| IIS rewrite | `deploy/web.config` copied to `C:\Inetpub\vhosts\jod.guru\httpdocs\web.config` |

`C:\jod\deploy\.env` (server only) holds `JOD_DB_PASSWORD`, `JOD_DEV_CONNECT_SECRET` (synthetic feed), `JOD_AUTH_SECRET` (signs JOD sessions, 32+ characters), `LINE_CHANNEL_ID` and `LINE_CHANNEL_SECRET`. `DEV_AUTH_SECRET` and `JOD_PORTAL_BASIC_AUTH` may still be there from the demo phase; nothing reads them.

LINE Login channel (LINE Developers Console, owned by JOD): callback URL `https://jod.guru/operator/api/auth/callback`, scopes `openid` and `profile`. Changing the channel only needs the two `LINE_*` values in `.env` and `docker compose up -d api operator` (no rebuild).

Grant a role to a person after their first LINE sign-in (find them by display name in `users`, newest first):

```powershell
docker exec jod-db-1 psql -U jod -d jod -c "SELECT id, display_name, created_at FROM users ORDER BY created_at DESC LIMIT 5"
docker exec jod-db-1 psql -U jod -d jod -c "INSERT INTO org_members (org_id, user_id, role) VALUES ('00000000-0000-4000-8000-000000000002', '<user id>', 'platform_admin')"
```

Redeploy (after copying the source to `C:\jod`):

```powershell
cd C:\jod\deploy
docker compose build
docker compose up -d
docker compose run --rm api node -r @swc-node/register scripts/migrate.ts
```

Seed or reset the synthetic data. This **wipes** all Phase 1 tables, including real accounts and their roles (grant them again afterwards):

```powershell
docker compose run --rm api node -r @swc-node/register scripts/seed.ts
```
