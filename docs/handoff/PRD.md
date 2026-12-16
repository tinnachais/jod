# Product Requirements Document — JOD v1.0
## 1. Product vision
จอด คือแอปค้นหาที่จอดรถในไทยที่ช่วยผู้ขับขี่ตัดสินใจก่อนถึงปลายทาง: มีช่องว่างหรือไม่ ค่าบริการเท่าไร ทางเข้าอยู่ตรงไหน และมีเงื่อนไขอะไรบ้าง. แตกต่างจากระบบจัดการที่จอดของผู้ประกอบการ: JOD เป็น discovery/aggregation layer ไม่เป็นระบบควบคุมไม้กั้นโดยตรง. PSS GO / GO X / GO S เป็นแหล่งข้อมูลเริ่มต้น; รองรับคู่แข่งและเจ้าของพื้นที่ผ่านระบบ onboarding เท่าเทียมกัน.

## 2. Goals & non-goals
- ลดเวลาค้นหาที่จอดและความไม่แน่นอน; แสดงตำแหน่ง ราคา ทางเข้า และข้อมูลความว่างที่ตรวจสอบแหล่งที่มาได้.
- ขยายข้อมูล nationwide โดยผสม verified static, live integrated และ community-submitted (ผ่าน moderation); ใช้ search-by-destination และ nearby.
- สร้าง trust: ข้อมูลล้าสมัยหรือหายต้องแสดง unknown ไม่อ้างว่าว่างหรือเต็ม; ไม่รับประกันช่องว่าง ณ เวลาไปถึง เว้นแต่มี reservation inventory ที่ยืนยันแล้ว.
- ให้ผู้ประกอบการบริหารข้อมูลและ integration เอง โดย platform เป็นผู้ยืนยันสิทธิ์ก่อนเผยแพร่.
- MVP ไม่รวม billing marketplace, LPR personal data, control barrier, room-by-room routing, EV payment, route navigation engine ที่สร้างเอง, advertising auction. ใช้ external navigation ไปทางเข้าที่เลือก.

## 3. Personas and jobs-to-be-done
| Persona | Job | Success |
|---|---|---|
| Guest driver | หาที่จอดใกล้ฉัน/ปลายทาง | ค้นหา ดูราคา/เวลาและนำทางโดยไม่สมัคร |
| Registered driver | บันทึกที่ชอบ แจ้งข้อมูล | sync favorites และ report tracking |
| EV driver | หา EV-compatible parking | filter EV เบื้องต้นพร้อมแยกข้อมูล charger จาก vacancy |
| Accessible driver | หา accessible bays/ทางเข้า | ข้อมูล verified; unknown ไม่ตีความเป็นไม่มี |
| Operator admin | ลงทะเบียนบริษัทและสถานที่ | claim / review / publish ตามสิทธิ์ |
| Site supervisor | ปรับราคา เวลา สถานะ | ส่ง versioned changes; ดูความสดของ feed |
| Partner integration engineer | ส่งข้อมูลเข้า JOD | API credential, id mapping, health, replay-safe ingestion |
| Platform moderator | ตรวจสอบข้อมูลและรายงาน | approve/reject พร้อมเหตุผลและ audit |
| Platform ops/support | ดูความพร้อมและแก้ปัญหา | แจ้งเตือน feed หยุด; ไม่แก้ field โดยไร้เหตุผล |
| Finance (future) | reconcile payments and payouts | ledger + provider settlement, disputes controlled |

## 4. Product modules / priorities
P0 = Phase 1 launch; P1 = Phase 2; P2 = Phase 3; P3 = Phase 4. ทุก P0 ต้องผ่าน acceptance ก่อนเปิดจริง.
| ID | Requirement | Priority | Acceptance |
|---|---|---|---|
| DISC-01 | Guest map + list, viewport query/clustering | P0 | Pan/zoom loads only published matching sites, no account |
| DISC-02 | Location permission and manual destination | P0 | Denied location → search or manually set area, not blocked |
| DISC-03 | Thai/English text and alias search | P0 | Search Thai and English, debounce, pagination |
| DISC-04 | Filters: available, max price, open, EV, accessible, vehicle type | P0 | Unknown values do not qualify positive filters |
| DISC-05 | Sort distance, price, availability | P0 | Deterministic ties, unknown last, label estimated price |
| SITE-01 | Site, building/zone/floor, entrances | P0 | Show address, hours, capacity if known, entrance pin/directions |
| SITE-02 | Rates with conditions/effective dates | P0 | Duration estimate only for supported rules; unknown excluded |
| SITE-03 | Photos, amenities, vehicle/height rules, contact | P0 | verified/unknown fields and timestamps; no media with PII |
| LIVE-01 | Authoritative provider ingestion | P0 | Accepted events normalized/deduplicated, rejects recorded |
| LIVE-02 | Real-time availability and confidence | P0 | Timestamp/source badge; stale goes unknown automatically |
| LIVE-03 | Applicable zone breakdown | P0 | No double-count between site/zone/category totals |
| LIVE-04 | Active map/details refresh or subscription | P0 | reconnect refetch; offline snapshot marked stale |
| AUTH-01 | Guest read; optional consumer login | P0 | Protected writes deny guest, public read works |
| AUTH-02 | Account/profile/privacy/delete request | P0 | revoke sessions, export/request delete workflow |
| AUTH-03 | Staff PSS ID federation and RBAC | P0 | tenant/site boundary verified per request |
| USER-01 | Favorites, history optional local | P0 | favorite sync; no background location history by default |
| USER-02 | Submit incorrect-data report | P0 | moderation ticket and confirmation |
| OPS-01 | Operator onboarding + claim verification | P0 | admin approval and evidence; unverified cannot publish |
| OPS-02 | Manage sites/entrances/zones/hours/rates/photos | P0 | versioned drafts and approval; public uses published copy |
| OPS-03 | Integration registry and mappings | P0 | credential scoped to assigned sites, rotated/revoked |
| OPS-04 | Live feed dashboard and incident alerts | P0 | show lag/rejected events/unknown sites, no raw PII |
| ADM-01 | Admin taxonomy, duplicate merge review | P0 | approved merge redirects old ID; audit trail |
| ADM-02 | Publishing and moderation queue | P0 | review approve/reject; no automatic untrusted publication |
| ADM-03 | Audit, metrics, helpdesk | P0 | sensitive changes recorded; support uses scoped access |
| COMM-01 | Community add missing place, photos/reviews | P1 | submissions moderated, one review per user/site editable |
| COMM-02 | Notify favorites when availability changes | P1 | opt-in, rate limit, no availability guarantee |
| COMM-03 | Owner verification & bulk import | P1 | validate CSV, row error preview, explicit commit |
| COMM-04 | Public Web SEO and LINE LIFF discovery | P1 | canonical URL, guest flow, deep links |
| BOOK-01 | Operator-defined bookable inventory/time | P2 | independent from overall vacancy |
| BOOK-02 | Quote/hold/confirm/cancel check-in | P2 | no double booking, expiry release, QR token single use |
| PAY-01 | Provider payment + verified callbacks | P2 | no client success authority, idempotent ledger |
| PAY-02 | Refund/cancellation policy and payout/reconciliation | P2 | policy snapshot, reconciled transactions and audit |
| PARK-01 | Ticketless session linking (opt-in) | P2 | partner-controlled access; separate from availability |
| PARK-02 | Monthly products and membership requests | P2 | capacity/approval, subscription policy |
| BIZ-01 | Promoted placement and operator analytics | P2 | ads labeled, no distortion of live counts, aggregated reports |
| MOB-01 | CarPlay/Android Auto discovery | P3 | only if eligible/approved; simplified safe driving UX |
| MOB-02 | Forecast availability | P3 | separate from current status; backtested, uncertainty |
| MOB-03 | EV charger feed / routing and mobility partners | P3 | charger state independent; partner authorization |
| API-01 | Partner developer API read / ingest | P0/P2 | ingestion P0; external paid read plan P2, quotas |
| QA-01 | Accessibility, performance, security, observability | P0 | tests pass; Thai/EN; WCAG-oriented design checks |

## 5. MVP experience (launch slice)
Open → allow location or manually select destination → browse map/list → tap parking card → see live/unknown, pricing and opening conditions → choose correct entrance → open external navigation. Account prompt only if saving/reporting. Public directory can work if no live connections initially. Staff onboarding, mapping & moderation necessary to keep directory reliable.

## 6. Success metrics (proposed targets; not actuals)
- Pilot: 20 contracted/published sites with at least 10 verified live integrations or equivalent PSS test sites; scale targets subject to inventory.
- Map search p95 backend ≤500 ms with warm index; app initial usable content p75 ≤3s on reasonable 4G device/network.
- API availability target 99.9% monthly excluding agreed maintenance; feed health separately by source (do not misrepresent partner uptime).
- Accepted authoritative event → public latest p95 ≤10s; default freshness 120s (only when partner cadence supports it).
- Directory accuracy: sampled ≥95% correct entrance coordinate/rate conditions (pilot operator validation); stale status mislabel zero in automated cases.
- Conversion: details→navigate, query→result, report response time, favorites retention; collect minimal consented analytics. No guaranteed commercial outcome.
- P2: zero oversell in concurrency test, zero duplicate ledger entries under callback retry, reconciliation differences queued for review.

## 7. Risks & dependencies
Data rights/inconsistent feeds; mobile location/maps contract; guest discovery and app store onboarding; Thai/EN address normalization; inaccurate rates; payment disputes and tax treatment; insurance and booking guarantee terms; partner service failures; cross-tenant leakage. Pilot with PSS first, then open operator API and measure accuracy before expansion. No scraping private operator endpoints; authorized contracts only.
