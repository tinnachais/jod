-- JOD v1 target reference schema; validate on target PostgreSQL/PostGIS before migration.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), display_name text, locale text NOT NULL DEFAULT 'th' CHECK(locale IN ('th','en')),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled','deletion_pending','deleted')),
 created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE identities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id),
 issuer text NOT NULL, subject text NOT NULL, UNIQUE(issuer,subject));
CREATE TABLE organizations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, kind text NOT NULL CHECK(kind IN ('operator','platform','partner')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','suspended')), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE org_members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organizations(id), user_id uuid NOT NULL REFERENCES users(id),
 role text NOT NULL CHECK(role IN ('owner','org_admin','site_manager','integration_engineer','analyst','moderator','support','finance','platform_admin','platform_ops')),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')), UNIQUE(org_id,user_id,role));
CREATE TABLE sites (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organizations(id), slug text UNIQUE NOT NULL,
 name_th text NOT NULL, name_en text, address_th text, address_en text, province text, district text,
 point geography(Point,4326) NOT NULL, timezone text NOT NULL DEFAULT 'Asia/Bangkok', site_type text NOT NULL,
 lifecycle text NOT NULL DEFAULT 'draft' CHECK(lifecycle IN ('draft','published','suspended','merged','archived')),
 public_version int NOT NULL DEFAULT 0, amenities jsonb NOT NULL DEFAULT '{}', contacts jsonb NOT NULL DEFAULT '{}',
 vehicle_rules jsonb NOT NULL DEFAULT '{}', aggregate_mode text NOT NULL DEFAULT 'site' CHECK(aggregate_mode IN ('site','zones')),
 merged_into uuid REFERENCES sites(id), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(merged_into IS NULL OR merged_into<>id));
CREATE INDEX sites_geo_idx ON sites USING GIST(point);
CREATE INDEX sites_org_idx ON sites(org_id,lifecycle);
CREATE INDEX sites_search_idx ON sites USING GIN(to_tsvector('simple',coalesce(name_th,'')||' '||coalesce(name_en,'')||' '||coalesce(address_th,'')||' '||coalesce(address_en,'')));
CREATE TABLE member_sites(member_id uuid REFERENCES org_members(id),site_id uuid REFERENCES sites(id),PRIMARY KEY(member_id,site_id));
CREATE TABLE site_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid NOT NULL REFERENCES sites(id), version int NOT NULL,
 base_version int NOT NULL, payload jsonb NOT NULL, state text NOT NULL CHECK(state IN ('draft','submitted','approved','rejected','superseded')),
 created_by uuid NOT NULL REFERENCES users(id), reviewed_by uuid REFERENCES users(id), review_note text, created_at timestamptz DEFAULT now(), reviewed_at timestamptz,
 UNIQUE(site_id,version));
CREATE TABLE zones (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid NOT NULL REFERENCES sites(id), parent_id uuid,
 name_th text NOT NULL, name_en text, kind text NOT NULL CHECK(kind IN ('building','floor','section','lot')), countable boolean NOT NULL DEFAULT false,
 nominal_capacity int CHECK(nominal_capacity>=0), active boolean NOT NULL DEFAULT true, UNIQUE(site_id,id),
 FOREIGN KEY(site_id,parent_id) REFERENCES zones(site_id,id), CHECK(parent_id IS NULL OR parent_id<>id));
CREATE TABLE entrances (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid NOT NULL REFERENCES sites(id),
 name_th text NOT NULL, name_en text, point geography(Point,4326) NOT NULL, direction text CHECK(direction IN ('entry','exit','both')),
 clearance_cm int CHECK(clearance_cm>0), notes text, active boolean NOT NULL DEFAULT true);
CREATE TABLE operation_hours (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid NOT NULL REFERENCES sites(id), weekday smallint NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 opens_at time NOT NULL, closes_at time NOT NULL, overnight boolean NOT NULL DEFAULT false, is_24h boolean NOT NULL DEFAULT false,
 CHECK(is_24h OR (overnight AND closes_at<=opens_at) OR (NOT overnight AND closes_at>opens_at)));
CREATE TABLE closures(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid NOT NULL REFERENCES sites(id), start_at timestamptz NOT NULL,end_at timestamptz NOT NULL,
 reason text, CHECK(end_at>start_at));
CREATE TABLE rate_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid NOT NULL REFERENCES sites(id), vehicle_type text NOT NULL,
 label_th text NOT NULL, label_en text, currency char(3) NOT NULL DEFAULT 'THB' CHECK(currency='THB'),
 base_amount_satang bigint CHECK(base_amount_satang>=0), rate_unit text CHECK(rate_unit IN ('hour','day','fixed','month','other')),
 rule_version int NOT NULL DEFAULT 1, rules jsonb NOT NULL DEFAULT '{}', supports_estimate boolean NOT NULL DEFAULT false,
 effective_from timestamptz NOT NULL, effective_to timestamptz, CHECK(effective_to IS NULL OR effective_to>effective_from));
CREATE TABLE claims (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organizations(id), site_id uuid REFERENCES sites(id),
 requested_by uuid NOT NULL REFERENCES users(id), evidence_key text, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 reviewed_by uuid REFERENCES users(id), reason text, created_at timestamptz DEFAULT now());
CREATE TABLE integrations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organizations(id), name text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('pss_go','pss_go_x','pss_go_s','third_party','manual')),
 credential_ref text NOT NULL, enabled boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE source_mappings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), integration_id uuid NOT NULL REFERENCES integrations(id), external_stream_id text NOT NULL,
 site_id uuid NOT NULL REFERENCES sites(id), zone_id uuid, vehicle_type text NOT NULL DEFAULT 'all',
 priority int NOT NULL DEFAULT 100, authoritative boolean NOT NULL DEFAULT false, enabled boolean NOT NULL DEFAULT true,
 freshness_seconds int NOT NULL DEFAULT 120 CHECK(freshness_seconds BETWEEN 30 AND 86400),
 UNIQUE(integration_id,external_stream_id), FOREIGN KEY(site_id,zone_id) REFERENCES zones(site_id,id));
-- Null zone is site scope. Prevent multiple active authoritative streams per scope/category.
CREATE UNIQUE INDEX one_authority ON source_mappings(site_id,COALESCE(zone_id,'00000000-0000-0000-0000-000000000000'::uuid),vehicle_type) WHERE authoritative AND enabled;
CREATE TABLE provider_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), integration_id uuid NOT NULL REFERENCES integrations(id),
 mapping_id uuid NOT NULL REFERENCES source_mappings(id), external_event_id text NOT NULL, payload_hash text NOT NULL,
 sequence bigint NOT NULL CHECK(sequence>=0), observed_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
 capacity int, occupied int, available int, event_state text NOT NULL CHECK(event_state IN ('accepted','older','rejected')),
 CHECK(capacity IS NULL OR capacity>=0), CHECK(occupied IS NULL OR occupied>=0), CHECK(available IS NULL OR available>=0),
 CHECK(capacity IS NULL OR available IS NULL OR available<=capacity), CHECK(capacity IS NULL OR occupied IS NULL OR occupied<=capacity),
 UNIQUE(integration_id,external_event_id));
CREATE INDEX events_mapping_idx ON provider_events(mapping_id,observed_at DESC);
CREATE TABLE availability_latest (
 mapping_id uuid PRIMARY KEY REFERENCES source_mappings(id), event_id uuid NOT NULL REFERENCES provider_events(id),
 sequence bigint NOT NULL, observed_at timestamptz NOT NULL, received_at timestamptz NOT NULL, fresh_until timestamptz NOT NULL,
 capacity int, occupied int, available int, CHECK(available IS NULL OR available>=0), CHECK(fresh_until>=observed_at));
CREATE TABLE favorites(user_id uuid REFERENCES users(id),site_id uuid REFERENCES sites(id),created_at timestamptz DEFAULT now(),PRIMARY KEY(user_id,site_id));
CREATE TABLE media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid REFERENCES sites(id), uploaded_by uuid NOT NULL REFERENCES users(id),
 object_key text UNIQUE NOT NULL, mime_type text NOT NULL, status text NOT NULL CHECK(status IN ('quarantine','approved','rejected')),
 created_at timestamptz DEFAULT now());
CREATE TABLE reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid REFERENCES sites(id), reporter_id uuid NOT NULL REFERENCES users(id),
 category text NOT NULL, detail text NOT NULL, status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewing','resolved','rejected')),
 assigned_to uuid REFERENCES users(id), resolution text, created_at timestamptz DEFAULT now());
CREATE TABLE reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id),site_id uuid NOT NULL REFERENCES sites(id),
 rating smallint NOT NULL CHECK(rating BETWEEN 1 AND 5),body text,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','rejected')),
 updated_at timestamptz DEFAULT now(),UNIQUE(user_id,site_id));
CREATE TABLE notification_preferences (
 user_id uuid REFERENCES users(id),channel text NOT NULL,topic text NOT NULL,enabled boolean DEFAULT false, updated_at timestamptz DEFAULT now(),PRIMARY KEY(user_id,channel,topic));
CREATE TABLE privacy_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id),kind text NOT NULL CHECK(kind IN ('export','delete')),
 status text NOT NULL DEFAULT 'open',created_at timestamptz DEFAULT now(),completed_at timestamptz);
CREATE TABLE audit_log(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid REFERENCES organizations(id),actor_id uuid REFERENCES users(id),
 action text NOT NULL,target_type text NOT NULL,target_id uuid,reason text,metadata jsonb NOT NULL DEFAULT '{}',created_at timestamptz DEFAULT now());
CREATE TABLE outbox(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),topic text NOT NULL,aggregate_id uuid NOT NULL,payload jsonb NOT NULL,
 created_at timestamptz DEFAULT now(),processed_at timestamptz,attempts int NOT NULL DEFAULT 0,next_retry_at timestamptz DEFAULT now());
CREATE INDEX outbox_pending_idx ON outbox(next_retry_at) WHERE processed_at IS NULL;
-- Phase 3: isolated bookable units (each row represents one reservable unit or virtual allocation).
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE bookable_resources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site_id uuid NOT NULL REFERENCES sites(id),zone_id uuid,
 vehicle_type text NOT NULL,label text NOT NULL,active boolean NOT NULL DEFAULT true,
 FOREIGN KEY(site_id,zone_id) REFERENCES zones(site_id,id));
CREATE TABLE booking_quotes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id),site_id uuid NOT NULL REFERENCES sites(id),
 starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,expires_at timestamptz NOT NULL, vehicle_type text NOT NULL,
 total_satang bigint NOT NULL CHECK(total_satang>=0),currency char(3) NOT NULL DEFAULT 'THB' CHECK(currency='THB'),
 policy_snapshot jsonb NOT NULL, CHECK(ends_at>starts_at));
CREATE TABLE bookings(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),quote_id uuid UNIQUE NOT NULL REFERENCES booking_quotes(id),user_id uuid NOT NULL REFERENCES users(id),
 site_id uuid NOT NULL REFERENCES sites(id),status text NOT NULL CHECK(status IN ('held','pending_payment','pending_confirmation','confirmed','checked_in','completed','cancelled','expired','exception')),
 hold_expires_at timestamptz NOT NULL,operator_ref text,created_at timestamptz DEFAULT now());
CREATE TABLE booking_allocations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),booking_id uuid UNIQUE NOT NULL REFERENCES bookings(id),resource_id uuid NOT NULL REFERENCES bookable_resources(id),
 time_range tstzrange NOT NULL,active boolean NOT NULL DEFAULT true,CHECK(NOT isempty(time_range)),
 EXCLUDE USING gist(resource_id WITH =,time_range WITH &&) WHERE(active));
CREATE TABLE checkin_tokens(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),booking_id uuid NOT NULL REFERENCES bookings(id),token_hash text UNIQUE NOT NULL,
 expires_at timestamptz NOT NULL,used_at timestamptz);
CREATE TABLE payments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),booking_id uuid NOT NULL REFERENCES bookings(id),provider text NOT NULL,
 provider_ref text,attempt_key text NOT NULL UNIQUE,amount_satang bigint NOT NULL CHECK(amount_satang>=0),
 currency char(3) NOT NULL DEFAULT 'THB' CHECK(currency='THB'),status text NOT NULL CHECK(status IN ('pending','succeeded','failed','refund_pending','part_refunded','refunded','exception')),
 created_at timestamptz DEFAULT now(), UNIQUE(provider,provider_ref));
CREATE TABLE payment_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),provider text NOT NULL,provider_event_id text NOT NULL,payload_hash text NOT NULL,payment_id uuid REFERENCES payments(id),
 received_at timestamptz DEFAULT now(), UNIQUE(provider,provider_event_id));
CREATE TABLE refunds(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),payment_id uuid NOT NULL REFERENCES payments(id),provider_ref text UNIQUE,
 amount_satang bigint NOT NULL CHECK(amount_satang>0),state text NOT NULL CHECK(state IN ('requested','pending','succeeded','failed')),
 request_key text NOT NULL UNIQUE,reason text NOT NULL,created_at timestamptz DEFAULT now());
CREATE TABLE ledger_entries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),journal_id uuid NOT NULL,entry_key text UNIQUE NOT NULL,
 org_id uuid REFERENCES organizations(id),payment_id uuid REFERENCES payments(id),refund_id uuid REFERENCES refunds(id),
 account_code text NOT NULL,amount_satang bigint NOT NULL CHECK(amount_satang<>0),currency char(3) NOT NULL DEFAULT 'THB' CHECK(currency='THB'),
 created_at timestamptz DEFAULT now());
CREATE TABLE idempotency_keys(
 actor_scope text NOT NULL,operation text NOT NULL,request_key text NOT NULL,request_hash text NOT NULL,result_status int,result_body jsonb,
 expires_at timestamptz NOT NULL,PRIMARY KEY(actor_scope,operation,request_key));
-- Application transactions must enforce same-org mappings, published-only projections, zone acyclicity,
-- event mapping/integration consistency, journal sum=0, valid state transitions, payment/refund totals,
-- and transactional outbox/inventory release. Add RLS or equivalent repository policies plus negative tests.
