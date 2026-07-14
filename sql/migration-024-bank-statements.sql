-- ============================================================================
-- Migration 024: Bank Statement Import
-- Adds bank_statements and bank_statement_lines for CSV/Excel import
-- ============================================================================

-- 1. Bank statement headers (one per upload)
CREATE TABLE IF NOT EXISTS public.bank_statements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  bank_account_id BIGINT NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  uploaded_by TEXT,
  statement_date DATE,
  opening_balance NUMERIC DEFAULT 0,
  closing_balance NUMERIC DEFAULT 0,
  total_credits NUMERIC DEFAULT 0,
  total_debits NUMERIC DEFAULT 0,
  line_count INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reconciled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bank_statements_tenant ON public.bank_statements(tenant_id);
CREATE INDEX IF NOT EXISTS idx_bank_statements_account ON public.bank_statements(bank_account_id);
CREATE INDEX IF NOT EXISTS idx_bank_statements_status ON public.bank_statements(status);

-- 2. Bank statement lines (individual transactions from the bank)
CREATE TABLE IF NOT EXISTS public.bank_statement_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID NOT NULL REFERENCES public.bank_statements(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  line_number INTEGER,
  transaction_date DATE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  reference TEXT,
  debit NUMERIC DEFAULT 0,
  credit NUMERIC DEFAULT 0,
  balance NUMERIC DEFAULT 0,
  raw_data JSONB DEFAULT '{}',
  -- Reconciliation tracking
  reconciled BOOLEAN DEFAULT false,
  reconciled_table TEXT,
  reconciled_id BIGINT,
  reconciled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bsl_tenant ON public.bank_statement_lines(tenant_id);
CREATE INDEX IF NOT EXISTS idx_bsl_statement ON public.bank_statement_lines(statement_id);
CREATE INDEX IF NOT EXISTS idx_bsl_date ON public.bank_statement_lines(transaction_date);
CREATE INDEX IF NOT EXISTS idx_bsl_reconciled ON public.bank_statement_lines(reconciled);

-- ============================================================================
-- DONE
-- ============================================================================
