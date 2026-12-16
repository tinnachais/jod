# System Scope
## Channels
| Channel | Phase | Scope |
|---|---|---|
| iOS/Android Flutter | 1 | Consumer map/list/search, details, directions, favorites, reports, privacy |
| jod.guru responsive web | 1 | Public discovery, shareable detail, brand, policy; SEO/LIFF improvements 2 |
| Operator Portal (web) | 1 | Organization verification, users, scoped site inventory, hours, rates, feed, reports |
| Platform Admin (web) | 1 | Review queue, directory, tenant management, integration status, audit, support |
| JOD Connect | 1 | signed ingestion, PSS adapter, sandbox, mapping and credential management |
| LINE LIFF | 2 | discovery and saved places deep link, consented notifications |
| JOD Reserve / Pay / Business | 3 | reservations, hosted payments, check-in, monthly products, settlement, promoted listings |
| CarPlay / Android Auto | 4 | eligibility-dependent nearby/route-safe discovery, no complex purchase while driving |
| Partner Data API | 3 | scoped/licensed aggregated/public data, quotas, attribution |
## Detailed modules
### Directory & catalog
Organization → site → zones → entrances. Zone may represent building, floor, lot section with parent hierarchy; only designated countable level contributes to site. Site types surface, multi-storey, mall, office, hotel, hospital, transit, airport, other. Published site has unique slug, locale text, verified geo point, address/subdistrict/district/province, operating timezone, photos and accessible entrance. Multi-access entrances can have entry/exit/both, height clearance, gate notes. Amenities typed as yes/no/unknown; vehicle rules (car, motorcycle, EV, accessible, van) and height are descriptive restrictions, not guaranteed inventory. Operator manages draft; platform approves version; optimistic version checks.
### Discovery
GET bbox map with bounds, zoom, filters; clusters if broad zoom; nearby query with explicit coordinate/radius; search name, aliases, Thai/English address and optional map geocoder. Bound page sizes and max radius; sort and cursor. Card displays name, distance (straight line until route provider), status/updated time, base rate label, route action. Detail shows rate effective/conditions, opening schedule/exception, contact and photo provenance; map route exactly to selected entrance. No current location storage by default; permission denied manual search works.
### Availability
Connectors send site/zone snapshots. Count totals and capacity nullable; UNKNOWN from no data, bad data, stale, unsupported vehicle type, or source outage. Freshness computed on read and expiry worker; external timestamps + received_at; sequence ordering per source mapping stream; authoritative mapping assignment. Manual reported values marked operator report, expiry and note; user tips never authoritative. Separate public operating state (OPEN/CLOSED/UNKNOWN) from availability. Show full only fresh authoritative zero; no false exact count from occupancy-only data unless known valid capacity.
### Rate & hours
Weekly local intervals and dated exceptions, timezone and overnight handling. Rate plan details vehicle type, currency, fixed/step/hour/day/grace/free cap conditions; only calculate when rule engine supports plan with duration and local time. Examples: 30 THB/hour, free first hour conditional receipt, daily cap and monthly plan. Unmodeled conditions shown as text, quote unavailable. No payment in Phase 1.
### Accounts & favorites
Optional OIDC consumer sign-in; server validates issuer/audience; identity mapping. Guest favorites local until consented merge on login. No account needed for basic discovery. Saved sites, preference locale, notification consent, delete/export request. No license plate needed for discovery.
### Operator & moderation
Apply/claim site with supporting evidence, verification by moderator, role/assigned sites, immutable audit. Manage site drafts, photo rights, pricing effective dates, hours/closures, integrations, event lag. Moderator accepts/rejects with reason, merges duplicates without changing external identity; platform suspend/recover. Reports severity, assignee, resolution, user communication; media upload via signed URL quarantine/sanitization. Bulk import dry run in phase 2.
### Reservation (phase 3)
Operator opts in. Inventory allocation by category/slot/time window distinct from public occupancy; quote snapshots, limited holds, expiration, confirmation, QR/check-in and cancellation policy. Order/payment lifecycles independent; reconciliation, late callback refund/exception; provider checkout; reserve partner entitlement confirmation. No promise until operator confirms and payment meets policy. Plate opt-in only if required by partner. No default automatic gate control.
### Payments, promotion, analytics (phase 3)
Provider-hosted checkout, token references only, integer satang/THB, append-only financial records; verified callback, partial/full refunds under policy, payout and reconciliation. Sponsored placement labeled; transparent organic rank. Operator analytics scoped and aggregated; finance/admin access separate. Monthly enquiries first, then recurring contracts after inventory/business approval.
### Not in scope unless separately approved
Building hardware procurement, replacing PSS GO lane controller, covert CCTV/LPR collection, unrestricted export of raw vehicle/identity data, accepting or storing card numbers, universal guarantee that parking is available on arrival, automatic scraping or impersonating third-party apps, full on-device turn-by-turn nav, nationwide SLA guarantee for third-party data.
## Definition of Done
Feature has IDs mapped to PRD, schema migration, API/execution tests, permission checks, bad/empty/stale UX, localization, audit/metrics, runbook, and acceptance sign-off. Feature flags per tenant/site. P2/P3 disabled until business prerequisites met.
