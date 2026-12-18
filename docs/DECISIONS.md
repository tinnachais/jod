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
| D12 | Auth: Bearer JWT. Production tokens are JOD's own (D20); an external OIDC provider can still be configured (`OIDC_ISSUER/AUDIENCE/JWKS_URL`, unused); a dev HS256 issuer `jod-dev` (`DEV_AUTH_SECRET`) for local/CI, refused when `NODE_ENV=production`. Users auto-provisioned from `identities(issuer, subject)` | |
| D13 | RBAC resolved server-side from `org_members`/`member_sites` per request; platform roles count only in a `platform` org; pending/suspended orgs grant nothing; out-of-scope resources return 404 (not 403) | avoids leaking site/integration existence |
| D14 | Site edits are versioned: one open draft/submitted version per site; `baseVersion` optimistic concurrency (409 `VERSION_CONFLICT`); approval applies the projection in one transaction, deactivating (not deleting) removed zones/entrances and end-dating rate plans | migration `0002_operator_workflow.sql`; outbox `site.published` + audit_log |
| D15 | Four-eyes: moderators cannot approve their own submission or claim; only orgs verified via an approved claim can be published; rejects need a reason | OPS-01 / ADM-02 |
| D16 | Integrations are created disabled with `credential_ref='pending'`; only platform ops enable them (credential ref `vault:`/`env:` + reason) and mark a stream authoritative; `credential_ref` is never returned by the API | |
| D17 | Endpoints added beyond `openapi.yaml`: `GET /operator/sites/{id}/draft`, `POST /operator/sites/{id}/withdraw`, `GET /operator/claims`, `GET /admin/site-versions/{id}`, `GET /admin/integrations` | added to `openapi.yaml` (marked `x-added`); spec lints clean (Redocly recommended rules) |
| D18 | Operator portal is Thai-only, keeps the token in `sessionStorage`; pins are placed on a Leaflet map (click/drag site pin, drag entrance pins) or typed/pasted; tiles via `NEXT_PUBLIC_MAP_TILE_URL` (OSM public tiles for dev only, see O2), no address search until a geocoder is chosen; media upload, reports moderation and `Idempotency-Key` are not built yet | next operator iteration |
| D19 | Team (O08): owners/org admins invite with single-use links (`/invite#token`, 7 days, SHA-256 stored, token only in body/fragment so never in URLs or logs); no e-mail sending yet. Org roles only (`owner, org_admin, site_manager, integration_engineer, analyst`) — platform roles refused (403 `ROLE_NOT_ALLOWED`); only owners touch owner/admin roles; no self-changes; last owner protected; site managers need ≥1 site; revoke takes effect on the next request (roles are resolved per request) | migration `0003_team.sql`; endpoints under `/operator/orgs/{orgId}/…` and `/operator/invitations/*` |

| D20 | JOD is its own user system, separate from PSS: accounts in `users`, sign-in proofs in `identities`, roles in `org_members` (D13). Operators sign in with **LINE Login** (code + PKCE; `POST /v1/auth/line` holds the channel secret, verifies LINE's ID token incl. nonce/audience, creates the account on first sign-in with no roles) and get a JOD session token (HS256 `JOD_AUTH_SECRET`, issuer `jod`, subject = `users.id`, 12 h, `JOD_SESSION_HOURS`). Disabled users are refused per request. No PSS ID dependency | resolves O3 for operators; consumer sign-in still open |
## Open — need an owner

| # | Question | Blocks |
|---|---|---|
| O1 | PSS API access: which product (GO / GO X / GO S), count semantics, sandbox credentials | Phase 1C connector |
| O2 | Map tiles & geocoding provider (MapTiler / Stadia / self-hosted OpenMapTiles; Nominatim/Photon self-host) | production map; app currently uses OSM tiles for dev only |
| O3 | Consumer sign-in for the mobile app/website (operators: LINE, D20) — reuse LINE via `/v1/auth/line` or add Apple/Google | favourites sync, reports |
| O4 | Hosting/infra (cloud vs PSS-managed), secrets vault, Redis | staging, production, D6/D7 |
| O5 | Store accounts / bundle ids (`guru.jod`) / app icon | store readiness (1D) |
| O6 | Data rights & copy for availability sources | pilot launch |
