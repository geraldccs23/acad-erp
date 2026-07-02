-- ============================================================================
-- TDP ERP Accounting — acct_core Schema
-- Migration: 310-acct-core
-- Layer:     Accounting Base (International)
-- Schema:    acct_core
-- Domain:    Accounting periods, chart of accounts, journals
-- ============================================================================
-- Ejecutar en orden: 120-core-organizations → 210-ps-core → 310-acct-core
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. SCHEMA
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS acct_core;

-- ============================================================================
-- 2. TABLES
-- ============================================================================

-- 2.1 Accounting Periods — monthly periods per client
CREATE TABLE IF NOT EXISTS acct_core.accounting_periods (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       UUID NOT NULL,
  organization_id UUID NOT NULL,
  year            INT NOT NULL,
  month           INT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'open',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_accounting_periods_client_year_month UNIQUE (client_id, year, month),
  CONSTRAINT chk_accounting_periods_month CHECK (month BETWEEN 1 AND 12)
);

CREATE INDEX IF NOT EXISTS idx_accounting_periods_client_id ON acct_core.accounting_periods (client_id);
CREATE INDEX IF NOT EXISTS idx_accounting_periods_organization_id ON acct_core.accounting_periods (organization_id);
CREATE INDEX IF NOT EXISTS idx_accounting_periods_status ON acct_core.accounting_periods (status);

-- 2.2 Chart of Accounts — hierarchical account catalog per client
CREATE TABLE IF NOT EXISTS acct_core.chart_of_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       UUID NOT NULL,
  organization_id UUID NOT NULL,
  parent_id       UUID,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL,
  type            TEXT NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_client_id ON acct_core.chart_of_accounts (client_id);
CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_organization_id ON acct_core.chart_of_accounts (organization_id);
CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_parent_id ON acct_core.chart_of_accounts (parent_id);
CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_type ON acct_core.chart_of_accounts (type);
CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_is_active ON acct_core.chart_of_accounts (is_active) WHERE is_active = true;

-- 2.3 Journal Entries — accounting entries grouped by transaction
CREATE TABLE IF NOT EXISTS acct_core.journal_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       UUID NOT NULL,
  organization_id UUID NOT NULL,
  period_id       UUID NOT NULL,
  entry_date      DATE NOT NULL,
  reference       TEXT,
  description     TEXT,
  status          TEXT NOT NULL DEFAULT 'draft',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_journal_entries_client_id ON acct_core.journal_entries (client_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_organization_id ON acct_core.journal_entries (organization_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_period_id ON acct_core.journal_entries (period_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_entry_date ON acct_core.journal_entries (entry_date);
CREATE INDEX IF NOT EXISTS idx_journal_entries_status ON acct_core.journal_entries (status);

-- 2.4 Journal Lines — debit/credit lines for each journal entry
CREATE TABLE IF NOT EXISTS acct_core.journal_lines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_entry_id UUID NOT NULL,
  account_id      UUID NOT NULL,
  debit           NUMERIC(14,2) NOT NULL DEFAULT 0,
  credit          NUMERIC(14,2) NOT NULL DEFAULT 0,
  description     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_journal_lines_journal_entry_id ON acct_core.journal_lines (journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account_id ON acct_core.journal_lines (account_id);

-- ============================================================================
-- 3. FOREIGN KEYS
-- ============================================================================

DO $$
BEGIN
  -- accounting_periods
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_accounting_periods_client_id') THEN
    ALTER TABLE acct_core.accounting_periods
      ADD CONSTRAINT fk_accounting_periods_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_accounting_periods_organization_id') THEN
    ALTER TABLE acct_core.accounting_periods
      ADD CONSTRAINT fk_accounting_periods_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  -- chart_of_accounts
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_chart_of_accounts_client_id') THEN
    ALTER TABLE acct_core.chart_of_accounts
      ADD CONSTRAINT fk_chart_of_accounts_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_chart_of_accounts_organization_id') THEN
    ALTER TABLE acct_core.chart_of_accounts
      ADD CONSTRAINT fk_chart_of_accounts_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_chart_of_accounts_parent_id') THEN
    ALTER TABLE acct_core.chart_of_accounts
      ADD CONSTRAINT fk_chart_of_accounts_parent_id
      FOREIGN KEY (parent_id) REFERENCES acct_core.chart_of_accounts(id);
  END IF;

  -- journal_entries
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_entries_client_id') THEN
    ALTER TABLE acct_core.journal_entries
      ADD CONSTRAINT fk_journal_entries_client_id
      FOREIGN KEY (client_id) REFERENCES ps_core.commercial_clients(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_entries_organization_id') THEN
    ALTER TABLE acct_core.journal_entries
      ADD CONSTRAINT fk_journal_entries_organization_id
      FOREIGN KEY (organization_id) REFERENCES core_organizations.organizations(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_entries_period_id') THEN
    ALTER TABLE acct_core.journal_entries
      ADD CONSTRAINT fk_journal_entries_period_id
      FOREIGN KEY (period_id) REFERENCES acct_core.accounting_periods(id);
  END IF;

  -- journal_lines
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_lines_journal_entry_id') THEN
    ALTER TABLE acct_core.journal_lines
      ADD CONSTRAINT fk_journal_lines_journal_entry_id
      FOREIGN KEY (journal_entry_id) REFERENCES acct_core.journal_entries(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_lines_account_id') THEN
    ALTER TABLE acct_core.journal_lines
      ADD CONSTRAINT fk_journal_lines_account_id
      FOREIGN KEY (account_id) REFERENCES acct_core.chart_of_accounts(id);
  END IF;
END $$;

COMMIT;
