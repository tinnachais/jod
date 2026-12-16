# จอด (JOD) — Complete Developer Handoff v2.1 (No Logo)
**jod.guru | Parking Aggregator & Mobility Marketplace**  
PSS Group (Thailand) · Product design baseline · 16 December 2026

## Objective
A neutral nationwide parking discovery platform, starting with PSS-connected locations, welcoming other operators. Public parking discovery is distinct from paid booking, payment, and access control. This package is a specification and prototype, not a deployed production application.

## Read in this order
1. `CLAUDE.md` — repository rules, phase gates, source of truth.
2. `docs/PRD.md` — product goals and acceptance criteria.
3. `docs/Scope.md` — module boundaries and detailed requirements.
4. `docs/Architecture.md` — deployment, backend, data processing, security.
5. `docs/ERD.md`, `database/schema.sql` — relational design and reference DDL.
6. `api/openapi.yaml` and `docs/API.md` — target REST contract and workflows.
7. `docs/Workflows.md`, `docs/RBAC.md`, `docs/UI_UX.md`, `ui/index.html` — behavior, access and interactive UI concept.
8. `docs/Integration.md`, `docs/Security_Privacy.md`, `docs/Commercial.md` — operator adapters, trust and optional future commercial services.
9. `docs/Roadmap.md`, `tests/Acceptance.md` — implementation plan and quality gates.
10. `ui/theme.css` — provisional UI colors only. Final branding, wordmarks and icons are intentionally excluded.

## How to use
Open Claude Code in the real target repository; provide the path to this pack. Paste `CLAUDE_IMPORT_PROMPT.md`. Clone/initialize a project separately if none exists. Claude should inspect existing stack first, implement Phase 1 vertical slices only, and surface decisions before activating booking/payment/access. No credentials or real operator API endpoints are assumed.

## Decisions and assumptions
- Proposed Flutter + Next.js + NestJS modular monolith + PostgreSQL/PostGIS + Redis + object storage; adapt to actual repo.
- Default TH/EN, THB integer satang, timestamps UTC, site time zone Asia/Bangkok.
- Public read without login. PSS ID via OIDC for staff, consumer identity via configured external login; PSS ID consumer availability must be confirmed.
- Availability thresholds and SLOs are proposed defaults. Only verified sources can expose live counts.
- PSS GO API contract is an internal discovery item; reference input contract is JOD's own normalized adapter boundary, not existing PSS API documentation.
- Map provider, payment provider, fees, legal/commercial rules, reserve inventory, data-sharing contracts and CarPlay/Android Auto eligibility require validation with PSS and partners.
- No actual location, price, or vacancy shown in prototypes is real; all example data are fictional. SQL is a reference baseline and must be tested in target PostgreSQL/PostGIS; OpenAPI is a target contract, not an API server.

## Branding status
Logo and app icon deliberately omitted at user request. Use plain product name จอด or JOD in UI; do not create, import, or reuse earlier logo assets. UI theme is a temporary blue/aqua direction and can be changed independently once identity is approved. Do not include app store icon or production branding until the design is approved. All technical PRD, Scope, ERD, API & architecture content retained from v2.0.
