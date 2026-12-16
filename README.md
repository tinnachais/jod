# JOD · จอด

Parking discovery & availability aggregator (jod.guru). Product, data model and API contract live in
[`docs/handoff`](docs/handoff) (source of truth); decisions and open questions in [`docs/DECISIONS.md`](docs/DECISIONS.md).

| Path | What |
|---|---|
| `services/api` | NestJS API — public discovery (`/v1/map`, `/v1/sites`, `/v1/sites/{id}`, `/v1/sites/{id}/availability`), JOD Connect signed ingest (`/v1/connect/events/availability`), health |
| `apps/mobile` | Flutter app for iOS and Android |
| `packages/contracts/openapi.yaml` | Target API contract (all phases) |
| `database/reference/schema.sql` | Reference schema; real migrations are in `services/api/migrations` |
| `brand/` | Draft logo and icon files (being refined) |
| `infra/docker-compose.yml` | Local PostGIS + Redis |

## Run locally

```bash
docker compose -f infra/docker-compose.yml up -d     # PostGIS (jod_dev + jod_test) and Redis
pnpm install
cd services/api && cp .env.example .env
pnpm db:migrate && pnpm db:seed                       # synthetic sites "ตัวอย่าง A–E"
pnpm dev                                              # http://localhost:3000/v1/health
JOD_DEV_CONNECT_SECRET=dev-only-not-a-real-secret node -r @swc-node/register scripts/simulate-feed.ts   # keeps counts live
cd ../../apps/mobile && flutter run
```

Tests: `pnpm --filter @jod/api test` (unit), `pnpm --filter @jod/api test:integration` (needs `jod_test` PostGIS),
`cd apps/mobile && flutter test`. CI runs all of them (`.github/workflows/ci.yml`).

All data in this repo is synthetic. Nothing is deployed automatically.
