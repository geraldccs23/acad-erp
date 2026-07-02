-- ============================================================================
-- TDP ERP Professional Services — ps_core Schema
-- Migration: 210-ps-core
-- Layer:     Professional Services Base
-- Schema:    ps_core
-- Domain:    Firms, clients, legal entities, people, contacts
-- ============================================================================
-- Ejecutar en orden: 120-core-organizations → 210-ps-core
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. SCHEMA
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS ps_core;

-- ============================================================================
-- 2. TABLES
-- ============================================================================

-- 2.1 Firms — professional services firms (e.g. ACAD)
CREATE TABLE IF NOT EXISTS ps_core.firms (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  name            TEXT NOT NULL,
  legal_name      TEXT,
  tax_id          TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_firms_organization_id ON ps_core.firms (organization_id);
CREATE INDEX IF NOT EXISTS idx_firms_is_active ON ps_core.firms (is_active) WHERE is_active = true;

-- 2.2 Commercial Clients — businesses or individuals that contract services
CREATE TABLE IF NOT EXISTS ps_core.commercial_clients (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id         UUID NOT NULL,
  organization_id UUID NOT NULL,
  name            TEXT NOT NULL,
  industry        TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commercial_clients_firm_id ON ps_core.commercial_clients (firm_id);
CREATE INDEX IF NOT EXISTS idx_commercial_clients_organization_id ON ps_core.commercial_clients (organization_id);
CREATE INDEX IF NOT EXISTS idx_commercial_clients_is_active ON ps_core.commercial_clients (is_active) WHERE is_active = true;

-- 2.3 Legal Entities — legal representation of a commercial client
CREATE TABLE IF NOT EXISTS ps_core.legal_entities (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       UUID NOT NULL,
  organization_id UUID NOT NULL,
  legal_name      TEXT NOT NULL,
  tax_id          TEXT,
  legal_type      TEXT,
  country_code    TEXT NOT NULL DEFAULT 'VE',
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legal_entities_client_id ON ps_core.legal_entities (client_id);
CREATE INDEX IF NOT EXISTS idx_legal_entities_organization_id ON ps_core.legal_entities (organization_id);
CREATE INDEX IF NOT EXISTS idx_legal_entities_tax_id ON ps_core.legal_entities (tax_id);
CREATE INDEX IF NOT EXISTS idx_legal_entities_is_active ON ps_core.legal_entities (is_active) WHERE is_active = true;

-- 2.4 People — natural persons associated to a client
CREATE TABLE IF NOT EXISTS ps_core.people (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       UUID NOT NULL,
  organization_id UUID NOT NULL,
  first_name      TEXT NOT NULL,
  last_name       TEXT NOT NULL,
  email           TEXT,
  phone           TEXT,
  role            TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_people_client_id ON ps_core.people (client_id);
CREATE INDEX IF NOT EXISTS idx_people_organization_id ON ps_core.people (organization_id);
CREATE INDEX IF NOT EXISTS idx_people_email ON ps_core.people (email);
CREATE INDEX IF NOT EXISTS idx_people_is_active ON ps_core.people (is_active) WHERE is_active = true;

-- 2.5 Contacts — communication channels for a commercial client
CREATE TABLE IF NOT EXISTS ps_core.contacts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       UUID NOT NULL,
  person_id       UUID,
  organization_id UUID NOT NULL,
  type            TEXT NOT NULL,
  value           TEXT NOT NULL,
  is_primary      BOOLEAN NOT NULL DEFAULT false,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contacts_client_id ON ps_core.contacts (client_id);
CREATE INDEX IF NOT EXISTS idx_contacts_person_id ON ps_core.contacts (person_id);
CREATE INDEX IF NOT EXISTS idx_contacts_organization_id ON ps_core.contacts (organization_id);
CREATE INDEX IF NOT EXISTS idx_contacts_type ON ps_core.contacts (type);
CREATE INDEX IF NOT EXISTS idx_contacts_is_active ON ps_core.contacts (is_active) WHERE is_active = true;

-- ============================================================================
-- 3. FOREIGN KEYS
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_firms_organization_id') THEN
    ALTER TABLE ps_core.firms
      ADD CONSTRAINT fk_firms_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_commercial_clients_firm_id') THEN
    ALTER TABLE ps_core.commercial_clients
      ADD CONSTRAINT fk_commercial_clients_firm_id
      FOREIGN KEY (firm_id) REFERENCES ps_core.firms(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_commercial_clients_organization_id') THEN
    ALTER TABLE ps_core.commercial_clients
      ADD CONSTRAINT fk_commercial_clients_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_legal_entities_client_id') THEN
    ALTER TABLE ps_core.legal_entities
      ADD CONSTRAINT fk_legal_entities_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_legal_entities_organization_id') THEN
    ALTER TABLE ps_core.legal_entities
      ADD CONSTRAINT fk_legal_entities_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_people_client_id') THEN
    ALTER TABLE ps_core.people
      ADD CONSTRAINT fk_people_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_people_organization_id') THEN
    ALTER TABLE ps_core.people
      ADD CONSTRAINT fk_people_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_contacts_client_id') THEN
    ALTER TABLE ps_core.contacts
      ADD CONSTRAINT fk_contacts_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_contacts_person_id') THEN
    ALTER TABLE ps_core.contacts
      ADD CONSTRAINT fk_contacts_person_id
      FOREIGN KEY (person_id) REFERENCES ps_core.people(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_contacts_organization_id') THEN
    ALTER TABLE ps_core.contacts
      ADD CONSTRAINT fk_contacts_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;
END $$;

-- ============================================================================
-- 4. SEED — ACAD firm linked to the ACAD organization
-- ============================================================================
INSERT INTO ps_core.firms (organization_id, name, legal_name)
VALUES ('00000000-0000-0000-0000-000000000001', 'ACAD', 'ACAD Asesoría Contable')
ON CONFLICT DO NOTHING;

COMMIT;
