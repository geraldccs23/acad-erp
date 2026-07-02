-- ============================================================================
-- TDP ERP Core — core_organizations Schema
-- Migration: 120-core-organizations
-- Layer:     TDP ERP Core (Platform)
-- Schema:    core_organizations
-- Domain:    Organizational hierarchy, tenant root
-- ============================================================================
-- Ejecutar en orden: 110-core-identity → 120-core-organizations → ...
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. SCHEMA
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS core_organizations;

-- ============================================================================
-- 2. TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS core_organizations.organizations (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name               TEXT NOT NULL,
  legal_name         TEXT,
  tax_id             TEXT,
  organization_type  TEXT NOT NULL DEFAULT 'firm',
  country_code       TEXT NOT NULL DEFAULT 'VE',
  timezone           TEXT NOT NULL DEFAULT 'America/Caracas',
  default_currency   TEXT NOT NULL DEFAULT 'VES',
  is_active          BOOLEAN NOT NULL DEFAULT true,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_organizations_tax_id ON core_organizations.organizations (tax_id);
CREATE INDEX IF NOT EXISTS idx_organizations_country_code ON core_organizations.organizations (country_code);
CREATE INDEX IF NOT EXISTS idx_organizations_is_active ON core_organizations.organizations (is_active) WHERE is_active = true;

-- ============================================================================
-- 3. SEED — ACAD organization with fixed UUID
-- ============================================================================
INSERT INTO core_organizations.organizations (id, name, legal_name, tax_id, organization_type, country_code)
VALUES ('00000000-0000-0000-0000-000000000001', 'ACAD', 'ACAD Asesoría Contable', NULL, 'accounting_firm', 'VE')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 4. FOREIGN KEYS — link core_identity tables to core_organizations
-- ============================================================================
-- These columns were created in 110-core-identity as plain UUID NOT NULL.
-- Now we add the formal FK constraints.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_users_organization_id'
  ) THEN
    ALTER TABLE core_identity.users
      ADD CONSTRAINT fk_users_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_roles_organization_id'
  ) THEN
    ALTER TABLE core_identity.roles
      ADD CONSTRAINT fk_roles_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_roles_organization_id'
  ) THEN
    ALTER TABLE core_identity.user_roles
      ADD CONSTRAINT fk_user_roles_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_sessions_organization_id'
  ) THEN
    ALTER TABLE core_identity.sessions
      ADD CONSTRAINT fk_sessions_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_api_tokens_organization_id'
  ) THEN
    ALTER TABLE core_identity.api_tokens
      ADD CONSTRAINT fk_api_tokens_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;
END $$;

COMMIT;
