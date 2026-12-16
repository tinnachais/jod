# ERD & Data Model
Reference executable DDL: database/schema.sql. PostgreSQL UUID primary keys; UTC timestamps; geography Point WGS84; monetary amounts integer satang. Public data derived from published catalog, never raw events.
```mermaid
erDiagram
  USERS ||--o{ IDENTITIES : authenticates
  USERS ||--o{ ORG_MEMBERS : joins
  ORGANIZATIONS ||--o{ ORG_MEMBERS : has
  ORG_MEMBERS ||--o{ MEMBER_SITES : scoped
  SITES ||--o{ MEMBER_SITES : assigned
  ORGANIZATIONS ||--o{ SITES : owns
  ORGANIZATIONS ||--o{ CLAIMS : requests
  SITES ||--o{ SITE_VERSIONS : versions
  SITES ||--o{ ZONES : contains
  ZONES o|--o{ ZONES : parent
  SITES ||--o{ ENTRANCES : access
  SITES ||--o{ OPERATION_HOURS : schedule
  SITES ||--o{ CLOSURES : exception
  SITES ||--o{ RATE_PLANS : tariffs
  ORGANIZATIONS ||--o{ INTEGRATIONS : connects
  INTEGRATIONS ||--o{ SOURCE_MAPPINGS : maps
  SITES ||--o{ SOURCE_MAPPINGS : sources
  ZONES o|--o{ SOURCE_MAPPINGS : scope
  SOURCE_MAPPINGS ||--o{ PROVIDER_EVENTS : receives
  SOURCE_MAPPINGS ||--o| AVAILABILITY_LATEST : latest
  USERS ||--o{ FAVORITES : saves
  SITES ||--o{ FAVORITES : saved
  SITES ||--o{ MEDIA : has
  SITES ||--o{ REPORTS : reported
  USERS ||--o{ REPORTS : submits
  USERS ||--o{ REVIEWS : writes
  SITES ||--o{ REVIEWS : reviewed
  USERS ||--o{ PRIVACY_REQUESTS : requests
  USERS ||--o{ NOTIFICATION_PREFERENCES : opts
  SITES ||--o{ BOOKABLE_RESOURCES : offers
  SITES ||--o{ BOOKING_QUOTES : quotes
  USERS ||--o{ BOOKING_QUOTES : requests
  BOOKING_QUOTES ||--o| BOOKINGS : commits
  BOOKINGS ||--o| BOOKING_ALLOCATIONS : reserves
  BOOKABLE_RESOURCES ||--o{ BOOKING_ALLOCATIONS : occupied
  BOOKINGS ||--o{ CHECKIN_TOKENS : has
  BOOKINGS ||--o{ PAYMENTS : attempts
  PAYMENTS ||--o{ PAYMENT_EVENTS : receives
  PAYMENTS ||--o{ REFUNDS : refunded
  PAYMENTS ||--o{ LEDGER_ENTRIES : posts
```
## Integrity decisions
- Site row plus normalized child tables are the published projection. Draft payload includes site, zone, entrance, rate, schedule & media references; review and publish on one transaction using base_version compare, validate ownership, no hierarchy cycles and correct category countability. Preserve IDs of unchanged children. Retire missing children rather than break external links. Approval creates audit/outbox. Merges are admin-reviewed redirects; verify source mapping reassignment.
- Identity mapping is unique issuer+subject, not email matching. One user may hold many scoped memberships.
- Organization ownership enforced by resolved site ID throughout; membership and mapping scope checked for every record and write. Add database RLS as defense-in-depth where feasible; not included in reference DDL.
- Source mapping per integration+external stream ID. Unique active authority by site+zone+vehicle category. Event identity unique per integration; source sequence must be monotonic within stream. Reset requires authorized remapping/epoch, no blind reset. Latest update compares sequence & observed_at.
- Booking uses preallocated virtual units with half-open [start,end) ranges. DB exclusion constraint blocks overlapping active allocations; transaction locks quote and checks hold validity. Release expired allocation transactionally; do not reuse until explicitly released. Hold/payment/confirm/refund transitions validated independently.
- Ledger: signed debit/credit convention, same journal currency, sum zero, append-only; balances derive from entries; never mutate historical rows. Refund totals validated with payment lock. Payout/batch settlements and invoices require provider/accounting-specific extension before launch.
- Audit_log and outbox are cross-cutting. Prevent normal application roles from updating/deleting audit/ledger; retention role separately controlled.
## Data class
Public: verified published site information, rate, aggregate availability. Internal: mapping keys/event summaries, claims, admin/audit. Personal: identity/profile, report/review author, booking. Restricted: PSP tokens/refs and optional plate (future isolated encrypted vault). No raw camera images/license plates in P0 schema.
## Migration order
1. Extensions/base organizations and identity. 2. Catalog/versions/geospatial. 3. Integration/latest/outbox. 4. Reports/favorites/privacy. 5. P1 reviews. 6. Optional P2 reservation/payment migrations after readiness. Reference SQL grouped for clarity, not a forced single production migration.
