-- ============================================================================
-- TDP ERP Venezuela — ve_regulations Schema
-- Migration: 410-ve-tax-profile
-- Layer:     Venezuela Regulatory Base
-- Schema:    ve_regulations
-- Domain:    Tax profiles, fiscal obligations, calendar, BCV rates
-- ============================================================================
-- Ejecutar en orden: 120-core-organizations → 210-ps-core → 310-acct-core → 410-ve-tax-profile
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. SCHEMA
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS ve_regulations;

-- ============================================================================
-- 2. TABLES
-- ============================================================================

-- 2.1 Tax Profiles — per-client Venezuelan tax configuration
CREATE TABLE IF NOT EXISTS ve_regulations.tax_profiles (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID NOT NULL,
  client_id                UUID NOT NULL,
  taxpayer_type            TEXT NOT NULL DEFAULT 'legal',
  is_special_taxpayer      BOOLEAN NOT NULL DEFAULT false,
  is_iva_withholding_agent BOOLEAN NOT NULL DEFAULT false,
  is_igtf_agent            BOOLEAN NOT NULL DEFAULT false,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tax_profiles_organization_id ON ve_regulations.tax_profiles (organization_id);
CREATE INDEX IF NOT EXISTS idx_tax_profiles_client_id ON ve_regulations.tax_profiles (client_id);

-- 2.2 Fiscal Obligations — catalogue of tax obligations per client
CREATE TABLE IF NOT EXISTS ve_regulations.fiscal_obligations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  client_id       UUID NOT NULL,
  obligation_code TEXT NOT NULL,
  name            TEXT NOT NULL,
  frequency       TEXT NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fiscal_obligations_organization_id ON ve_regulations.fiscal_obligations (organization_id);
CREATE INDEX IF NOT EXISTS idx_fiscal_obligations_client_id ON ve_regulations.fiscal_obligations (client_id);
CREATE INDEX IF NOT EXISTS idx_fiscal_obligations_code ON ve_regulations.fiscal_obligations (obligation_code);
CREATE INDEX IF NOT EXISTS idx_fiscal_obligations_is_active ON ve_regulations.fiscal_obligations (is_active) WHERE is_active = true;

-- 2.3 Fiscal Calendar — due dates for each obligation per period
CREATE TABLE IF NOT EXISTS ve_regulations.fiscal_calendar (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  client_id       UUID NOT NULL,
  obligation_id   UUID NOT NULL,
  period_year     INT NOT NULL,
  period_month    INT,
  due_date        DATE NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_fiscal_calendar_period_month CHECK (period_month IS NULL OR period_month BETWEEN 1 AND 12)
);

CREATE INDEX IF NOT EXISTS idx_fiscal_calendar_organization_id ON ve_regulations.fiscal_calendar (organization_id);
CREATE INDEX IF NOT EXISTS idx_fiscal_calendar_client_id ON ve_regulations.fiscal_calendar (client_id);
CREATE INDEX IF NOT EXISTS idx_fiscal_calendar_obligation_id ON ve_regulations.fiscal_calendar (obligation_id);
CREATE INDEX IF NOT EXISTS idx_fiscal_calendar_due_date ON ve_regulations.fiscal_calendar (due_date);
CREATE INDEX IF NOT EXISTS idx_fiscal_calendar_status ON ve_regulations.fiscal_calendar (status);

-- 2.4 BCV Rates — official exchange rates from Banco Central de Venezuela
CREATE TABLE IF NOT EXISTS ve_regulations.bcv_rates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  rate_date       DATE NOT NULL,
  currency        TEXT NOT NULL,
  rate            NUMERIC(14,6) NOT NULL,
  source          TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bcv_rates_organization_id ON ve_regulations.bcv_rates (organization_id);
CREATE INDEX IF NOT EXISTS idx_bcv_rates_date ON ve_regulations.bcv_rates (rate_date);
CREATE INDEX IF NOT EXISTS idx_bcv_rates_currency ON ve_regulations.bcv_rates (currency);
CREATE INDEX IF NOT EXISTS idx_bcv_rates_date_currency ON ve_regulations.bcv_rates (rate_date, currency);

-- ============================================================================
-- 3. FOREIGN KEYS
-- ============================================================================

DO $$
BEGIN
  -- tax_profiles
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tax_profiles_organization_id') THEN
    ALTER TABLE ve_regulations.tax_profiles
      ADD CONSTRAINT fk_tax_profiles_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tax_profiles_client_id') THEN
    ALTER TABLE ve_regulations.tax_profiles
      ADD CONSTRAINT fk_tax_profiles_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  -- fiscal_obligations
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fiscal_obligations_organization_id') THEN
    ALTER TABLE ve_regulations.fiscal_obligations
      ADD CONSTRAINT fk_fiscal_obligations_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fiscal_obligations_client_id') THEN
    ALTER TABLE ve_regulations.fiscal_obligations
      ADD CONSTRAINT fk_fiscal_obligations_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  -- fiscal_calendar
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fiscal_calendar_organization_id') THEN
    ALTER TABLE ve_regulations.fiscal_calendar
      ADD CONSTRAINT fk_fiscal_calendar_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fiscal_calendar_client_id') THEN
    ALTER TABLE ve_regulations.fiscal_calendar
      ADD CONSTRAINT fk_fiscal_calendar_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fiscal_calendar_obligation_id') THEN
    ALTER TABLE ve_regulations.fiscal_calendar
      ADD CONSTRAINT fk_fiscal_calendar_obligation_id
      FOREIGN KEY (obligation_id) REFERENCES ve_regulations.fiscal_obligations(id);
  END IF;

  -- bcv_rates
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_bcv_rates_organization_id') THEN
    ALTER TABLE ve_regulations.bcv_rates
      ADD CONSTRAINT fk_bcv_rates_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;
END $$;

COMMIT;
