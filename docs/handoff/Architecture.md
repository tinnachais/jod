# Architecture
## Strategy
Start modular monolith (NestJS/TypeScript + workers) not microservice sprawl. Public client Flutter and responsive Next.js web; separate scoped operator/admin interfaces. PostgreSQL + PostGIS as source of truth; Redis for cache/rate limits/queues/fan-out, object storage for sanitized media. Auth external OIDC (PSS ID staff first). Deployment cloud or PSS-managed with TLS and backups; infra provider not finalized.
```mermaid
flowchart TB
  Mobile[Flutter iOS Android] --> Edge[CDN WAF API Gateway]
  Web[Next.js Public Web] --> Edge
  Portal[Operator Console] --> Edge
  Admin[Platform Admin] --> Edge
  Edge --> API[NestJS modular API]
  API <--> ID[OIDC Identity Provider]
  API <--> DB[(PostgreSQL PostGIS)]
  API <--> Cache[(Redis)]
  API --> Storage[(Object Storage)]
  PSS[PSS GO / GO X / GO S] --> Gateway[JOD Connect adapters]
  Other[Authorized operator platforms] --> Gateway
  Gateway --> Ingest[Signed ingest endpoint]
  Ingest --> DB
  DB --> Worker[Outbox and background workers]
  Worker --> Cache
  Worker --> Live[WebSocket gateway]
  Live --> Mobile
  Live --> Web
  Worker --> Alerts[Alerts / notifications]
  API --> Maps[Map and geocoding provider]
  API --> PSP[Hosted PSP - Phase 3]
```
## Module boundaries
| Module | Responsibilities | Storage |
|---|---|---|
| Identity/RBAC | OIDC verification, scopes, membership | users, identities, org_members, member_sites |
| Catalog | sites, zones, entrances, draft/public versions | sites, site_versions, zones, entrances |
| Search | text/geospatial query, cluster/read models | PostGIS, GIN indexes, Redis short TTL |
| Pricing/hours | effective rate/operational evaluation | rate_plans, operation_hours, closures |
| Availability | latest authoritative per stream, staleness/aggregation | provider_events, availability_latest |
| Integrations | partner credentials, mappings, replay protection | integrations, source_mappings |
| Community | reports, favorites, reviews, media | favorites, reports, reviews, media |
| Moderation | claims, version publication, merges | claims, site_versions, audit_log |
| Booking | quote/hold/reservation/check-in | bookable_resources, bookings, booking_allocations |
| Payment | PSP session/callbacks, refunds, finance | payments, payment_events, ledger_entries |
| Notifications | outbox to delivery providers | outbox, notification_preferences |
| Insights | privacy-minimized metrics | aggregated read model (later) |
## Data path
1. Partner sends signed event with source ID, mapping ID, event UUID, observed_at, sequence, counts.
2. Gateway validates credential, source scope, replay time, payload schema and ID mapping; reject bad payload into scoped log.
3. One DB transaction inserts dedup event, updates latest only if newer source ordering, writes outbox event. Duplicate with same body returns accepted/duplicate; same ID with changed body rejects conflict. Old valid event may be stored but not replace latest. Do not update public timestamp for duplicate.
4. Worker reconciles configured site/zone aggregation, refreshes cache by mapping + public site ID, sends sanitized live delta, records lag. Outbox retries with dedup downstream; dead-letter after bounded retries.
5. Viewer receives latest state + observedAt/freshUntil; server computes stale on any read; client schedules expiry even if socket disconnected.
## Availability calculation
Choose explicit authoritative stream for site (site snapshot OR aggregate of non-overlapping counted zones). If all child streams fresh, sum known available and capacities; one unknown → parent exact count unknown, can show known subset with labeled coverage. Do not sum accessible/EV subsets into total. If availability absent but capacity and occupancy valid for same scope, derive capacity−occupied; invalid count rejects/alerts. Closure shown separately, not overwrite vacancy. Defaults for live source TTL 120 seconds, configurable with verified cadence; manual reported status TTL 15 min (label manual, not live); thresholds AVAILABLE if count > max(5,ceil(capacity×0.1)), LIMITED if 1..threshold, FULL if 0, UNKNOWN otherwise. Without capacity use threshold 5 for count. Do not use traffic light alone; label source, count, time, uncertainty.
## API conventions
REST /v1; first page + opaque cursor; bbox max size and result cap. Use JSON, UUID, UTC RFC3339, integer satang. OIDC bearer for protected calls; HMAC partner events with ISO timestamp, request path, raw body hash, nonce; TLS; versioned APIs. OpenAPI describes intended JOD API, not existing operator APIs. Server-side location queries param bounding and precise matching. Unknown returned null not 0; user IDs/credentials never exposed public.
## Operations
Deploy stateless API replicas behind gateway, Next.js served via CDN, active workers separately; managed or self-managed Postgres with PITR, encrypted backup and restore drill, Redis replicated and no authoritative records. Protect private DB and queues in private network. Dev/staging/prod separate credentials and datasets; synthetic test data only. CI lint/typecheck/unit/integration, OpenAPI breaking diff, migrations validated on disposable PostGIS, container scan, staged release. Kubernetes not required initially; containerized staging and prod with health checks.
## Scalability targets (design assumptions)
Pilot 20–200 sites, target scale 10k locations, 2k peak concurrent viewers, 50 ingest events/s burst and 150 search/s burst as test targets; load-test before declaring capacity. Spatial index and precomputed read summaries; Redis cache short TTL + freshness computed on read; bounding box cluster at broad zoom; partition event table when volume warrants; retention jobs. Split ingestion/search only if bottleneck proven.
## Reliability/security
Request correlation, log redaction, metrics: HTTP p95/error, cache hit, event age, mapping errors, socket reconnect, queue lag, stale ratio, moderation backlog. Alert on critical mapping/bad data, feed age per source, DB and backup. Proposed RPO 15 min/RTO 4h for catalog and booking data; confirm with infra owner. Payment/provider availability separately measured. In DB outage show cached timestamped data only as unknown, no writes silently lost; booking/payment fail closed. Use feature flags, rollback app and forward-fix migrations. Never rely on Redis locks alone for booking correctness.
