# JOD Connect — Provider Integration
## Adapter approach
PSS GO cloud preferred when it offers site capacity/occupancy data; PSS GO X on-prem / GO S lane data may be routed through approved existing site integration or outbound connector. Do not assume any existing API function or database table. Discover actual PSS schemas, authentication, count semantics and site owner authorization with engineers before coding adapters. A lane count alone does not guarantee site occupancy (missing events/initial stock/re-entry); reconcile with trusted count/sensor and mark unknown if not dependable. Do not connect directly to lane controller, write commands or send license plates/camera frames.
- Adapter interface: discoverSites(), fetchSnapshot(mapping), healthCheck(), normalize(raw) -> AvailabilityEvent. Push preferred; authorized polling fallback per rate limit/cadence.
- Each approved integration gets credential key ID/secret via secure delivery, mapping list, sandbox, sample event; secret stored in vault, rotated with grace window, revoked immediately when compromised.
- Mapping contract: external stream id, JOD site/zone, category, usable capacity definition, source method, refresh cadence, TTL, countability and authority. PSS operator and JOD platform sign off test evidence.
- For on-prem, outbound TLS only, no public inbound ports; buffer bounded (default 24h proposed), credential per integration, monitor agent health. MQTT can be internal transport but expose normalized signed REST boundary; no open anonymous topics.
- Initial sync: site mapping preview, compare actual count at pilot sites, validate zero/full/unknown cases, test restarts and reconciliation, approve authority. Never add occupancy from building totals and floor totals simultaneously.
## Integration certification checklist
| Check | Evidence |
|---|---|
| Data sharing and scope | Owner approved fields and site IDs; rate/metadata rights |
| Count semantics | All/vehicle subset, occupancy baseline, usable capacity, reserved/blocked handling |
| Contract | HMAC, UUID/event id, sequence, timestamp, payload schema, TLS |
| Data quality | Replay, older events, missing fields, negative/over-capacity, future dates, 0 valid |
| Failure | Stale, offline, duplicate mapping, credential revoked, transport retry |
| Privacy | No driver-level data/plate, logs redacted |
| Approval | Signed test evidence then enable feature flag |
## Third-party onboarding
Partner portal apply, verify operator, map external IDs, issue sandbox keys, run conformance tests, approve production credentials. Batch catalog import phase 2; never scrape private endpoints. Static verified site has no live count. Public data syndication/paid API phase 3; require licensing and quotas.
## Mapping provider
Choose provider after coverage/cost/license evaluation in Thailand; interface geocode/searchPlaces/routeLink/mapTile. Store only permitted data per contract, attribute provider, avoid caching prohibited content. User can choose Google Maps/Apple Maps or compatible installed app using allowlisted destination coordinates. Do not infer entrance from geocoded building center.
