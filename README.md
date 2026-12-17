# JOD · จอด

Parking discovery & availability aggregator (jod.guru). Product, data model and API contract live in
[`docs/handoff`](docs/handoff) (source of truth); decisions and open questions in [`docs/DECISIONS.md`](docs/DECISIONS.md).

| Path | What |
|---|---|
| `services/api` | NestJS API — public discovery (`/v1/map`, `/v1/sites`, `/v1/sites/{id}`, `/v1/sites/{id}/availability`), JOD Connect signed ingest (`/v1/connect/events/availability`), operator & moderation (`/v1/me`, `/v1/operator/*`, `/v1/admin/*`, Bearer JWT), health |
| `apps/web` | Next.js public website (Thai), jod.guru: map + list search with live availability, shareable site pages (`/sites/{id}`), data & privacy page |
| `apps/operator` | Next.js operator portal (Thai): car-park owners edit sites → submit → JOD moderators review a side-by-side diff → approve publishes; org claims; integrations & stream mappings; team invites & role/site assignment |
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

Operator portal (needs the API above running with `DEV_AUTH_SECRET` set in `services/api/.env`):

```bash
cd apps/operator && cp .env.example .env.local     # same DEV_AUTH_SECRET as the API
pnpm dev                                            # http://localhost:3001 → pick a synthetic dev user
```

Dev users (seeded, sign-in via the dev token route — disabled in production and when `DEV_AUTH_SECRET` is unset):

| Subject | Role | Sees |
|---|---|---|
| `dev-owner` | owner, ผู้ให้บริการตัวอย่าง | all its sites, integrations, claims |
| `dev-site-manager` | site_manager | edits site B only |
| `dev-integrator` | integration_engineer | integrations; reads site A |
| `dev-other-owner` | owner of a second org | its Chiang Mai site only (cannot see the first org) |
| `dev-moderator` | platform moderator | review queue (sites & org claims) |
| `dev-ops` | platform ops | enable integrations, set authoritative streams |
| `dev-admin` | platform admin | everything + audit log |
| `dev-newcomer` | none (created on first sign-in) | use it to accept a team invitation link from the owner's ทีมงาน page |

Tests: `pnpm --filter @jod/api test` (unit), `pnpm --filter @jod/api test:integration` (needs `jod_test` PostGIS),
`pnpm --filter @jod/operator build`, `cd apps/mobile && flutter test`. CI runs all of them (`.github/workflows/ci.yml`).

All data in this repo is synthetic. Nothing is deployed automatically.
