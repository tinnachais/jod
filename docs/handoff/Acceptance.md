# Acceptance Matrix & Test Scenarios
| ID | Given / When | Then |
|---|---|---|
| DISC-01 | guest opens map with valid bbox | only published matching sites/clusters, bounded response |
| DISC-02 | location denied | manual destination works; no repeated coercive prompt |
| DISC-03 | search Thai/English and alias | deterministic matching; no unpublished site |
| DISC-04 | unknown availability/EV/rate; positive filter | excluded from matching specific condition, shown normally unfiltered |
| DISC-05 | price compare across unsupported plans | unknown last, no false estimate |
| SITE-01 | choose distinct entrance | correct coordinates in external navigation link |
| SITE-02 | overnight/holiday/24h schedules | local time correctly evaluated; exceptions override |
| LIVE-01 | duplicate same event / changed body | same event duplicate; conflicting body 409; no extra outbox |
| LIVE-02 | positive, low, zero counts | state valid; zero fresh full; after TTL count null UNKNOWN |
| LIVE-02b | clock future/negative/over-capacity, mismatched total | reject, do not refresh latest |
| LIVE-03 | same floor + building total, incomplete zones | no double count; incomplete aggregate unknown with coverage |
| LIVE-04 | disconnect and cached socket | freshUntil expires without server push; reconnect refetch |
| AUTH-01 | absent/expired token | public read works; protected request 401 |
| AUTH-03 | org A requests/edits org B site or credential | deny; no leak, no audit mutation outside scope |
| OPS-01 | unverified claim | no publication authority |
| OPS-02 | two editors with same version | second stale edit 409; approved projection unchanged until approval |
| OPS-04 | source revoked or disabled | ingestion fails, public latest invalidated, admin status visible |
| ADM-01 | merge duplicate | old slug redirects to verified target; mappings reviewed |
| ADM-02 | approve/reject version | reason, actor, time audit; reject leaves old live catalog |
| USER-01 | guest saves local then login | explicit merge; dedup by site/user |
| USER-02 | report malformed/oversized body | validation with accessible error; no raw PII leak |
| COMM-01 | upload with malicious file/EXIF | quarantine/reject or sanitized media; not public before review |
| BOOK-01 | two concurrent hold attempts same unit/overlap | at most one succeeds; second conflict |
| BOOK-02 | expired hold while PSP success arrives | never revive; exception/refund workflow |
| BOOK-02b | repeated check-in token | first consumes atomically; second denied |
| PAY-01 | forged callback or wrong amount/currency | reject/exception; not confirmed |
| PAY-02 | same signed callback delivered twice | one financial journal; provider acknowledgment safe |
| PAY-02b | refund beyond captured amount | reject in transaction; refund policy preserved |
| QA-01 | SQL injection, XSS, SSRF, cross-tenant ID, rate abuse | blocked and logged without leaking secrets |
| QA-02 | 2k viewers/150 query/s/50 ingest/s synthetic | measure p95/lag; gate actual results vs targets |
| QA-03 | backup restore | validate catalog, events, idempotency, booking integrity before recovery |
## Required automation
Unit: pricing/hours and state calculation (time injected), geometry filter, HMAC, permission resolver. Integration: disposable PostgreSQL+PostGIS, migration and exclusion constraint, outbox retry, cursor, payment verification simulator. Contract: lint OpenAPI; partner sample fixtures; breaking diff. E2E guest→search→details→navigate, driver favorites, operator draft→admin publish, feed update→stale. Manual iOS/Android map permission, TH/EN, accessibility, screen rotation, poor network. Load test without real partner data. These are planned tests; not executed against an application here.
