# Database schema

PostgreSQL is the single source of truth (see `architecture.md`). Redis holds only
transient seat locks — never durable state.

Conventions used throughout:
- Every table has `created_at`, `updated_at` (both `TIMESTAMPTZ NOT NULL DEFAULT now()`).
- `bookings` and `payments` are never hard-deleted — a `status` column carries lifecycle state.
- Every foreign key has an index. Every column used in a hot-path `WHERE` (seat
  availability, agency-scoped queries) has an index.
- Primary keys are `UUID DEFAULT gen_random_uuid()` (requires the `pgcrypto` extension).
- Money columns are integers (XAF has no subunit in practice for this product — see
  `ui-context.md`: no decimals are ever displayed), stored as whole XAF amounts.

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
```

---

## users

One table for all three roles. `agency_id` is null for `passenger` and `superadmin`,
set for `agency_staff`. Role and `agency_id` become JWT claims at login — never
re-derived from a client-supplied value afterwards (`code-standards.md`).

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| phone | VARCHAR(20) UNIQUE NOT NULL | E.164-ish, primary login identifier for all roles |
| email | VARCHAR(255) UNIQUE | nullable; optional, not used for login at MVP |
| password_hash | TEXT NOT NULL | bcrypt |
| full_name | VARCHAR(255) NOT NULL | |
| role | VARCHAR(20) NOT NULL DEFAULT 'passenger' | CHECK IN ('passenger','agency_staff','superadmin') |
| agency_id | UUID NULL REFERENCES agencies(id) | required for `agency_staff`, null otherwise |
| phone_verified | BOOLEAN NOT NULL DEFAULT FALSE | set true after OTP verification |
| is_active | BOOLEAN NOT NULL DEFAULT TRUE | soft-disable instead of delete |
| preferred_language | VARCHAR(2) NOT NULL DEFAULT 'en' | CHECK IN ('en','fr') — see `ui-context.md` |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `phone` (unique, already indexed), `role`, `agency_id`.

CHECK constraint: `agency_staff` rows must have `agency_id IS NOT NULL`; `passenger`
and `superadmin` rows must have `agency_id IS NULL`. Enforce at the DB level:

```sql
ALTER TABLE users ADD CONSTRAINT chk_agency_role
  CHECK (
    (role = 'agency_staff' AND agency_id IS NOT NULL)
    OR (role IN ('passenger', 'superadmin') AND agency_id IS NULL)
  );
```

---

## refresh_tokens

Backs the httpOnly-cookie refresh flow (`code-standards.md` — Auth section). Stored
hashed, never in plaintext; rotated on every use.

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| user_id | UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE | |
| token_hash | TEXT NOT NULL | SHA-256 of the raw token |
| expires_at | TIMESTAMPTZ NOT NULL | |
| revoked_at | TIMESTAMPTZ NULL | set on rotation/logout |
| user_agent | TEXT NULL | for session listing / "log out other devices" (future) |
| ip | INET NULL | |
| created_at | TIMESTAMPTZ | |

Indexes: `user_id`.

---

## agencies

A tenant row — never a hardcoded name/ID anywhere in code (`code-standards.md`).

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| name | VARCHAR(255) NOT NULL | e.g. "Vatican Express" — data, not code |
| slug | VARCHAR(255) UNIQUE NOT NULL | URL-safe identifier |
| logo_url | TEXT NULL | used on `ETicketView` per `ui-context.md` |
| contact_phone | VARCHAR(20) NULL | |
| contact_email | VARCHAR(255) NULL | |
| status | VARCHAR(20) NOT NULL DEFAULT 'pending' | CHECK IN ('pending','active','suspended') |
| commission_rate_override | NUMERIC(5,4) NULL | falls back to global `COMMISSION_RATE` constant when null |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `slug` (unique), `status`.

---

## routes

A city pair, not tied to a date/time (glossary in `project-overview.md`).

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| agency_id | UUID NOT NULL REFERENCES agencies(id) | agency-scoped, per marketplace model |
| origin_city | VARCHAR(255) NOT NULL | |
| destination_city | VARCHAR(255) NOT NULL | |
| distance_km | INTEGER NULL | |
| is_active | BOOLEAN NOT NULL DEFAULT TRUE | |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `agency_id`, composite `(origin_city, destination_city)` for passenger search.

---

## buses

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| agency_id | UUID NOT NULL REFERENCES agencies(id) | |
| plate_number | VARCHAR(50) NOT NULL | |
| model | VARCHAR(255) NULL | |
| total_seats | INTEGER NOT NULL | |
| seat_layout | JSONB NOT NULL | seat map definition (rows/columns, blocked seats e.g. driver seat) |
| is_active | BOOLEAN NOT NULL DEFAULT TRUE | |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `agency_id`. Unique `(agency_id, plate_number)`.

---

## trips

One specific bookable departure (glossary): route + bus + date + time.

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| agency_id | UUID NOT NULL REFERENCES agencies(id) | denormalized for scoped-query performance |
| route_id | UUID NOT NULL REFERENCES routes(id) | |
| bus_id | UUID NOT NULL REFERENCES buses(id) | |
| departure_date | DATE NOT NULL | |
| departure_time | TIME NOT NULL | 24-hour, per `ui-context.md` display convention |
| base_price | INTEGER NOT NULL | whole XAF |
| status | VARCHAR(20) NOT NULL DEFAULT 'scheduled' | CHECK IN ('scheduled','in_progress','completed','cancelled') |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `agency_id`, `route_id`, composite `(route_id, departure_date)` — the
passenger search hot path ("route + date").

---

## seat_availability

The durable source of truth for seat state (`architecture.md` — seat locking section).
One row per seat per trip.

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| trip_id | UUID NOT NULL REFERENCES trips(id) | |
| seat_number | VARCHAR(10) NOT NULL | e.g. "12A" |
| status | VARCHAR(20) NOT NULL DEFAULT 'available' | CHECK IN ('available','held','sold','blocked') |
| booking_id | UUID NULL REFERENCES bookings(id) | set once held/sold |
| updated_at | TIMESTAMPTZ | |

Indexes: **unique** `(trip_id, seat_number)` — this is the constraint that makes
double-selling structurally impossible even if the Redis lock layer fails; `trip_id`
alone (seat map read); `booking_id`.

---

## bookings

Never hard-deleted. `passenger_full_name`/`passenger_phone` are stored directly on
the booking (not only via `user_id`) because counter bookings (glossary) are created
by staff for a walk-in passenger who may have no account.

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| booking_reference | VARCHAR(20) UNIQUE NOT NULL | human-readable, shown on e-ticket/QR |
| agency_id | UUID NOT NULL REFERENCES agencies(id) | denormalized for staff scoping |
| trip_id | UUID NOT NULL REFERENCES trips(id) | |
| user_id | UUID NULL REFERENCES users(id) | null for counter bookings without an account |
| passenger_full_name | VARCHAR(255) NOT NULL | snapshot, independent of `users.full_name` |
| passenger_phone | VARCHAR(20) NOT NULL | snapshot |
| channel | VARCHAR(20) NOT NULL | CHECK IN ('online','counter') |
| status | VARCHAR(20) NOT NULL DEFAULT 'pending' | CHECK IN ('pending','confirmed','cancelled','expired') |
| total_amount | INTEGER NOT NULL | whole XAF, sum of seat prices |
| commission_amount | INTEGER NOT NULL DEFAULT 0 | computed at confirmation time from `COMMISSION_RATE` |
| cancelled_at | TIMESTAMPTZ NULL | |
| cancellation_reason | TEXT NULL | |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `agency_id`, `trip_id`, `user_id`, `booking_reference` (unique), `status`
(staff daily manifest/revenue views filter on this).

## booking_seats

A booking can cover more than one seat; junction table keeps `seat_availability`
one-row-per-seat while allowing multi-seat bookings.

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| booking_id | UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE | |
| seat_number | VARCHAR(10) NOT NULL | |
| price | INTEGER NOT NULL | whole XAF, price for this specific seat |

Indexes: `booking_id`. Unique `(booking_id, seat_number)`.

---

## payments

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| booking_id | UUID NOT NULL REFERENCES bookings(id) | |
| provider | VARCHAR(20) NOT NULL | CHECK IN ('campay','cinetpay','monetbil','card') |
| provider_reference | VARCHAR(255) UNIQUE NOT NULL | aggregator's transaction ref — idempotency key, see `workflows.md` |
| amount | INTEGER NOT NULL | whole XAF |
| currency | VARCHAR(3) NOT NULL DEFAULT 'XAF' | |
| status | VARCHAR(20) NOT NULL DEFAULT 'pending' | CHECK IN ('pending','confirmed','failed','refunded') |
| raw_payload | JSONB NOT NULL | full webhook callback, kept for reconciliation/disputes |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `booking_id`, `provider_reference` (unique — this is what makes webhook
idempotency enforceable at the DB level, not just in application logic).

Note: `raw_payload` may contain the payer's Mobile Money phone number — do not log
this table's contents at `info` level (`code-standards.md` security checklist).

---

## notifications

Fire-and-forget dispatch log for the `notifications` module (`architecture.md` —
in-process event emitter today, queue later; this table's shape doesn't change either way).

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| user_id | UUID NULL REFERENCES users(id) | null for counter-booking passengers without an account |
| phone | VARCHAR(20) NULL | snapshot, used when `user_id` is null |
| channel | VARCHAR(20) NOT NULL | CHECK IN ('sms','email') |
| event_type | VARCHAR(50) NOT NULL | e.g. `booking_confirmed`, `seat_hold_expiring` |
| payload | JSONB NOT NULL | |
| status | VARCHAR(20) NOT NULL DEFAULT 'queued' | CHECK IN ('queued','sent','failed') |
| created_at | TIMESTAMPTZ | |

Indexes: `user_id`.

---

## Extension points (explicitly not built now, per "out of scope" in `project-overview.md`)
- No `loyalty_points` or cross-agency discount tables.
- No `gps_positions` table.
- `commission_rate_override` on `agencies` is the only per-tenant pricing hook — no
  dynamic/surge pricing columns anywhere.
