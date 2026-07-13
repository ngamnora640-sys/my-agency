-- Matches database-schema.md's `agencies` and `buses` tables exactly.
-- Also adds the FK constraint on users.agency_id that migration 001 deferred
-- (that migration ran before this table existed).

CREATE TABLE IF NOT EXISTS agencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(255) UNIQUE NOT NULL,
  logo_url TEXT,
  contact_phone VARCHAR(20),
  contact_email VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended')),
  commission_rate_override NUMERIC(5,4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agencies_slug ON agencies (slug);
CREATE INDEX IF NOT EXISTS idx_agencies_status ON agencies (status);

CREATE TABLE IF NOT EXISTS buses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id UUID NOT NULL REFERENCES agencies (id),
  plate_number VARCHAR(50) NOT NULL,
  model VARCHAR(255),
  total_seats INTEGER NOT NULL,
  seat_layout JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_buses_agency_id ON buses (agency_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_buses_agency_plate ON buses (agency_id, plate_number);

-- Deferred from migration 001: now that agencies exists, add the real FK.
ALTER TABLE users ADD CONSTRAINT fk_users_agency
  FOREIGN KEY (agency_id) REFERENCES agencies (id);
