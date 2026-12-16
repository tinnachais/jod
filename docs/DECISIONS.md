# Decisions & open questions

Status as of the Phase 1A foundation. "Open" items need a product/infra owner before Phase 1C/1D.

## Taken (follow the handoff docs)

| # | Decision | Notes |
|---|---|---|
| D1 | Stack: Flutter (iOS/Android) + NestJS modular monolith + PostgreSQL/PostGIS; Next.js web/portal later | per `docs/handoff/Architecture.md` |
| D2 | pnpm workspace monorepo: `apps/mobile`, `services/api`, `packages/contracts`, `infra` | Next.js apps (`apps/web`, operator, admin) not created yet |
| D3 | Raw SQL (`pg`) + forward-only SQL migrations, no ORM | PostGIS-heavy queries; migrations per phase |
| D4 | Phase 1 migration only (`0001_phase1_core.sql`); Phase 2 (reviews, notification prefs) and Phase 3 (booking/payment) tables deferred | reference: `database/reference/schema.sql` |
| D5 | Added `sites.aliases text[]` | needed for acceptance DISC-03 alias search; not in reference schema |
| D6 | JOD Connect key id = integration UUID; secret via `credential_ref` | `env:NAME` resolver for dev/CI only — refuses in production |
| D7 | Nonce replay cache is in-memory | **must move to Redis before running >1 API replica** |
| D8 | Search/map compute availability & opening state in the app layer over a bounded candidate set (≤500) | fine for pilot (20–200 sites); add precomputed read summaries before 10k sites |
| D9 | Cursor is an opaque offset over a deterministic order | revisit with keyset pagination when read models exist |
| D10 | Malformed / oversized Connect bodies are rejected by the body parser (400/413) before signature check | no processing happens; documented in tests |
| D11 | Mobile uses Draft brand colours (Forest/Lime) and plain-text "จอด"; no logo/app icon shipped in-app | brand still being refined |

## Open — need an owner

| # | Question | Blocks |
|---|---|---|
| O1 | PSS API access: which product (GO / GO X / GO S), count semantics, sandbox credentials | Phase 1C connector |
| O2 | Map tiles & geocoding provider (MapTiler / Stadia / self-hosted OpenMapTiles; Nominatim/Photon self-host) | production map; app currently uses OSM tiles for dev only |
| O3 | Identity provider (PSS ID / Apple / Google / LINE) for consumer + operator sign-in | favourites sync, reports, operator portal |
| O4 | Hosting/infra (cloud vs PSS-managed), secrets vault, Redis | staging, production, D6/D7 |
| O5 | Store accounts / bundle ids (`guru.jod`) / app icon | store readiness (1D) |
| O6 | Data rights & copy for availability sources | pilot launch |
