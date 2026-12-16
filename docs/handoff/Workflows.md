# Core Workflows & State Machines
## Discovery
```mermaid
flowchart TD
 A[Open app] --> B{Location granted?}
 B -->|Yes| C[Nearby map]
 B -->|No| D[Manual destination search]
 D --> C
 C --> E[Filters and list]
 E --> F[Site detail]
 F --> G{Entrance selected?}
 G -->|Yes| H[Open external directions]
 G -->|No| I[Select entrance or use site pin with warning]
 I --> H
 F --> J[Favorite/report]
 J --> K[Optional sign in]
```
Offline: cached published detail with banner and unknown vacancy; no background access, no purchase while offline. Empty result: clear filters or expand radius. Location denied: manual search. Unknown rates: show ask operator, no numeric estimate.
## Operator onboarding/publication
Apply/claim → identity & evidence review → approve membership → draft catalog → submit version → moderator validates address, map entrances, source rights, tariff conditions → approve public projection or reject with reason → edit new draft. Existing published version remains while edits pending. Suspend immediately for serious data issues, audit actor/reason, recovery review. Duplicate merge preserves redirect and verified mapping.
## Availability state
```mermaid
stateDiagram-v2
 [*] --> UNKNOWN
 UNKNOWN --> AVAILABLE: valid fresh count above threshold
 UNKNOWN --> LIMITED: fresh positive count below threshold
 UNKNOWN --> FULL: fresh zero
 AVAILABLE --> LIMITED: fresh lower count
 LIMITED --> AVAILABLE: fresh larger count
 LIMITED --> FULL: fresh zero
 FULL --> AVAILABLE: fresh count above threshold
 FULL --> LIMITED: fresh positive count
 AVAILABLE --> UNKNOWN: expiry or source disabled
 LIMITED --> UNKNOWN: expiry or source disabled
 FULL --> UNKNOWN: expiry or source disabled
```
Closure independent. A stale/invalid new packet does not refresh old TTL. When recovering use valid latest snapshot and signed feed, not extrapolation. Conflicting non-authoritative streams never overwrite.
## Reports
Open→reviewing→resolved/rejected. Report captures author/site/category/detail; staff records action; public changes go through same version review. User gets case status, not internal notes or other users' PII. Media quarantine until safe/approved.
## Booking and payment P2 (Phase 3)
```mermaid
stateDiagram-v2
 [*] --> held: quote valid and inventory allocated
 held --> pending_payment: hosted checkout
 held --> pending_confirmation: no payment needed
 pending_payment --> pending_confirmation: verified PSP success
 pending_confirmation --> confirmed: operator entitlement verified
 confirmed --> checked_in: token redeemed
 checked_in --> completed: service ended
 held --> expired: hold time elapsed
 pending_payment --> expired: hold time elapsed
 held --> cancelled: cancellation
 confirmed --> cancelled: policy permits
 pending_confirmation --> exception: partner cannot confirm
 expired --> exception: late PSP success
```
- Quote TTL proposed 5 min; hold TTL proposed 10 min, confirm with partner. Server clock authoritative. Quote does not reserve inventory.
- Hold transaction locks quote, checks owner/site/expiry, allocates one resource in [start,end), DB exclusion prevents overlaps. Expire and release in same transaction. Payment callback verifies amount and event, does not revive expired hold. Operator confirmation before voucher. Failure after paid → exception/refund/reconcile. Zero-cost hold skips PSP only if permitted.
- Confirmed QR opaque short-lived signed token or random hash; never encode plate/payment data. Check-in requires operator site scope, valid booking window, atomic single-use redemption. No automated barrier command in initial release.
- Cancellation verifies policy snapshot; release future allocation transactionally; finance refund independent and tracked. Active checked-in stay handled by support, not simple cancellation.
## Payment state
pending→succeeded/failed/exception; succeeded→refund_pending→part_refunded/refunded or exception; each callback immutable and verified. Booking status independent. Repeated/out-of-order callback no regression; reconcile with provider, not UI return. Journal entries balanced; refunds cannot exceed captured amount.
## Offline/source recovery
Connector queue bounded and encrypted per operator; retry jitter. After reconnection send newest valid snapshot, then authorized historical events for analytics without replacing latest. Worker expiry marks public unknown by freshUntil even when websocket fails. Support alert if feed old; app offers navigation but warns data unknown.
