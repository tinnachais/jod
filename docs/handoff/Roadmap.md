# Delivery Roadmap
Illustrative schedule, not a committed deadline; depends on team and PSS API access. Parallel frontend/backend work and one product/QA lead assumed.
| Phase | Duration estimate | Deliverables | Release gate |
|---|---|---|---|
| 0 Discovery & contracts | 1–2 weeks | API discovery, source semantics, map provider, identity, target env, design sign-off | verified integration & approved architecture |
| 1A Foundation | 2 weeks | repo structure, environments, migrations, RBAC identity, catalog draft/projection, seed | CI passes; tenant negative tests |
| 1B Discovery | 3–4 weeks | map/list/search, details/rates/hours/entrances, responsive web, favorites/report | manual location and public guest flow; synthetic acceptance |
| 1C Live & ops | 3–4 weeks | connector PSS pilot, event ingest, live freshness, operator/admin queues, observability | verified data rights, zero false fresh status, pilot validation |
| 1D Pilot hardening | 2 weeks | UAT, accessibility, restore drill, store readiness, alert/runbook | signed product/security/ops go/no-go |
| 2 Community & expansion | 4–6 weeks | suggestions/reviews/photos, bulk import, LINE LIFF, notifications, more partners | moderation and opt-in verified |
| 3 Booking/payments | 6–10+ weeks | inventory, booking, hosted PSP, confirmation, check-in, refunds/reconciliation, business products | legal/finance/operator sign-off, concurrency & payment UAT |
| 4 Smart mobility | discovery then estimate | forecasting, EV integrations, car platform eligibility, external data API | compliance and data quality |
## Suggested repo layout
apps/mobile (Flutter), apps/web, apps/operator, apps/admin (Next.js or shared app with isolated routes), services/api (NestJS modules), services/worker, packages/contracts, packages/design-tokens, infra, tests. Adopt existing stack if compatible. Generate types from OpenAPI when contract narrowed; migration files per phase. Test data synthetic. Staging before production.
## Phase 1 acceptance release checklist
PSS-connected pilot feed tested in coordination with operator, location manual fallback, map/provider license, accurate rates/entrances, feed stale after TTL, audit, consent/privacy reviewed, access negative tests, crash/error alerts, store asset approval (blocked until logo confirmed), restore drill, support ownership. No P2 actions shown unless feature enabled and prerequisites met.
