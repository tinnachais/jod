# UI/UX Specification
## Design direction
Use provisional UI colors (Azure #007FC3, Fresh Aqua #5AE3CF, White #FFFFFF, Dark Action #07557D, Text #12344B), TH/EN type Inter/Noto Sans Thai, platform system fallback. Logo and App Icon intentionally excluded; use plain text “จอด” in Thai and “JOD” in English. Minimum interactive target ~44px, labels alongside status color, large text and screen reader support. Map is primary; list is equal alternative. No fake live data. On mobile keep map visible beneath bottom sheet; no duplicate headings, avoid clutter.
## Consumer navigation
Bottom tabs Explore (default), Saved, Activity, Profile. Search sheet, map/list toggle, detail and directions stack. Guest can discover without login; saving can stay local, report/write prompts login. Future booking route shown only feature enabled.
| ID | Screen | Components / actions | States & outcomes |
|---|---|---|---|
| M01 | Explore/map | search field, quick filters, current location, markers count/?, selected site bottom sheet | permission denied/manual; stale; clusters; no results; offline |
| M02 | Destination search | recent local (opt-in), suggestions, manual location, clear | loading, invalid, no suggestion, geocoder unavailable |
| M03 | Filter sheet | vehicle, availability, hours, EV, accessible, comparable max rate, clear/apply | default unknown included; positive filters exclude unknown |
| M04 | List | distance label, price, status count/time, sort, pagination | empty, retry, stale, skeleton |
| M05 | Site detail | name/address, status+timestamp/source, entrance, hours, rate conditions, amenities, zone list, photos, contact, favorite, navigate | stale, no data, closed, unknown tariff, no entrance |
| M06 | Entrances | list and direction icon, gate rules, map anchor | choose entry/both, site pin fallback and warn |
| M07 | Saved | favorite cards and remove | empty CTA, sync failure, guest local |
| M08 | Sign in | OIDC login, return to action, skip | user cancel, provider down; never block discovery |
| M09 | Report problem | category, description, optional photo phase 2, submit | validation, confirm ticket, offline draft |
| M10 | Activity | own reports, future bookings | empty, refresh, status |
| M11 | Profile/privacy | locale, notification settings, consent, export/delete, sign out | pending request and error; explicit confirmation |
| M12 | Add missing place (2) | pin, name, evidence, submit | pending moderator decision |
| M13 | Review (2) | star/text, submit/edit, own moderation state | pending/rejected/published |
| M14 | Notification settings (2) | channel and favorite status alert opt-in | consent, frequency cap |
| M15 | Booking quote (3) | arrival/departure, vehicle, itemized total, cancellation policy | unavailable, expired, unknown fees not allowed |
| M16 | Hold / payment (3) | expiry timer, hosted checkout, pending verification | expired/failed/retry, no unverified success |
| M17 | Booking detail (3) | confirmed status, entry QR, entrance, cancellation/refund status | expired, exception, checked in, completed |
| M18 | Monthly parking (3) | plan, constraints/application | request status; no guarantee |
## Operator screens
| ID | Screen | Primary components | Key states |
|---|---|---|---|
| O01 | Onboarding | org profile, claim evidence, terms/account | pending, reject reason, verified |
| O02 | Dashboard | verified sites, live/unknown, feed lag, report queue | no site, outage, scope |
| O03 | Sites | scoped table/search, add site, version/public state | draft/published/review, rejected |
| O04 | Site editor | tabs location, entrances, zones, amenities, photos, rates/hours | field validation, dirty, conflict, preview |
| O05 | Integrations | feed list, last packet, error rate, mapping health | pending authority, stale, revoked, test only |
| O06 | Mapping detail | mapping IDs, scope/category, TTL, test event + request approval | conflicts, rejected, missing field |
| O07 | Reports | scoped case list, status, correction request | review, resolution |
| O08 | Team | member invite, role/site assignment, revoke | pending/forbidden |
| O09 | Reservations (3) | inventory grid, booking list, check-in | exhausted, conflict, no-show, exception |
| O10 | Revenue (3) | transactions, refunds, settlements, exports | reconcile/dispute, scoped read-only vs approval |
## Admin screens
| ID | Screen | Primary components | States |
|---|---|---|---|
| A01 | Operations dashboard | feed freshness, stale reason, published sites, queues, alerts | system outage/degraded, filter by org |
| A02 | Claims | evidence and request history, approve/reject with reason | pending/approved/rejected |
| A03 | Catalog review | side-by-side draft vs live, map/entrance, tariff, approve/reject | version conflict |
| A04 | Directory | search, suspend/merge/redirect workflow | confirmation and audit |
| A05 | Integration health | provider metrics, lag, scope mapping, enable/revoke | stale, bad data, revoked |
| A06 | Report/moderation | priority queue, notes, resolution, audit | SLA, reassign |
| A07 | RBAC/tenants | org status, scoped roles, privilege controls | access denied |
| A08 | Audit/support | actor/time/resource, request ID, restricted case | sanitized export |
| A09 | Finance (3) | reconciliation queue, refund approval, journal view | mismatch/exception |
## Public web & in-car
W01 responsive map/list and W02 canonical site detail/metadata, W03 privacy/help/terms/partner application. LIFF discovery share link (phase 2). In-car screen only after eligibility confirmed: nearby/search intent, safe simplified list, destination navigation with approved templates; no text-heavy screens or transaction while driving.
## UI interaction rules
- Marker: 42 available, 3 limited, 0 full, ? unknown; use accessible name e.g. "ลานจอด A ว่าง 42 คัน อัปเดต 10 วินาทีที่แล้ว". Color supplementary. Selected marker links card; map pan does not lose filters. Cluster tap zooms. Permission denied user can search manually.
- Footer action navigate dominant dark-blue, save secondary. Info status with timestamp and source inline. Unknown text: "ยังไม่มีข้อมูลที่จอดว่างล่าสุด" and last reported date if available. No red/green guess.
- Rate label "เริ่มต้น..." only when comparable published amount present; conditions explicit; estimated label not quote. Hours local timezone; overnight note.
- Operator desktop left nav, tables sortable/paginated, status chips with text, side-by-side version diff. Approve/reject require reason for rejection and sensitive decisions. Site manager cannot assign authoritative feed.
- Accessibility: keyboard navigation for web, visible focus, text scaling, contrast (dark text on aqua), non-map list fallback, avoid motion, Thai/English layout length tests.
## Prototype
Open ui/index.html locally. Demonstrates 3 roles, mock map/list, filters, selected detail, entrance navigation demo, favorite/report, operator review and admin decision. This is a browser UX prototype with fictional site names and data, not connected to API or a real map. All other screen designs defined above; implement platform screen flows per PRD.
