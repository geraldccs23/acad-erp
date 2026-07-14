-- ============================================================================
-- Migration 023: Multi-Tenant Architecture
-- Run AFTER migration-011-remove-supabase.sql
-- Adds: tenants, tenant_users, tenant_id to all business tables
-- ============================================================================

-- ============================================================================
-- 1. TENANTS TABLE (companies)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  rif TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  logo_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenants_slug ON public.tenants(slug);
CREATE INDEX IF NOT EXISTS idx_tenants_is_active ON public.tenants(is_active);

-- ============================================================================
-- 2. TENANT_USERS (users ↔ tenants mapping)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tenant_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner', 'admin', 'accountant', 'viewer')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tenant_users_tenant_user_unique UNIQUE (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_users_user ON public.tenant_users(user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_users_tenant ON public.tenant_users(tenant_id);

-- ============================================================================
-- 3. TENANT_INVITES (invite users to a tenant)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tenant_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner', 'admin', 'accountant', 'viewer')),
  invited_by UUID REFERENCES public.users(id),
  accepted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '7 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 4. ADD TENANT_ID TO BUSINESS TABLES
-- Only to tables that represent company-specific data.
-- NOT to: users, api_tokens, roles, brands, product_brands, banks (shared catalogs)
-- ============================================================================

-- Helper: add tenant_id column if not exists
DO $$
DECLARE
  tbl TEXT;
  tenn TEXT := 'tenant_id';
  cols TEXT[] := ARRAY[
    'accounts_payable', 'bank_accounts', 'bank_initial_balances',
    'cashier_closings', 'cashea_installments',
    'customers', 'couriers', 'sellers',
    'deliveries', 'delivery_zones',
    'envios_nacionales',
    'expense_recipients', 'expenses',
    'income_lines', 'income_payments', 'incomes',
    'inventory_movements',
    'payable_payments',
    'products', 'purchase_lines', 'purchase_order_lines', 'purchase_orders',
    'stock_snapshot_lines', 'stock_snapshots',
    'suppliers',
    'support_tickets', 'support_messages',
    'transferencias_internas_v4',
    'wa_instances', 'wa_conversations', 'wa_messages',
    'fordmac_config', 'fordmac_runs', 'fordmac_run_items', 'fordmac_results',
    'sync_logs', 'daily_rates',
    'employees', 'attendance_logs',
    'sales_lines'
  ];
BEGIN
  FOREACH tbl IN ARRAY cols LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = tenn
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ADD COLUMN %I UUID REFERENCES public.tenants(id) ON DELETE CASCADE', tbl, tenn);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 5. INDEXES ON TENANT_ID
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  cols TEXT[] := ARRAY[
    'accounts_payable', 'bank_accounts', 'bank_initial_balances',
    'cashier_closings', 'cashea_installments',
    'customers', 'couriers', 'sellers',
    'deliveries', 'delivery_zones',
    'envios_nacionales',
    'expense_recipients', 'expenses',
    'income_lines', 'income_payments', 'incomes',
    'inventory_movements',
    'payable_payments',
    'products', 'purchase_lines', 'purchase_order_lines', 'purchase_orders',
    'stock_snapshot_lines', 'stock_snapshots',
    'suppliers',
    'support_tickets', 'support_messages',
    'transferencias_internas_v4',
    'wa_instances', 'wa_conversations', 'wa_messages',
    'fordmac_config', 'fordmac_runs', 'fordmac_run_items', 'fordmac_results',
    'sync_logs', 'daily_rates',
    'employees', 'attendance_logs',
    'sales_lines'
  ];
BEGIN
  FOREACH tbl IN ARRAY cols LOOP
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tenant_id ON public.%I(tenant_id)', tbl, tbl);
  END LOOP;
END $$;

-- ============================================================================
-- 6. UPDATE TENANTS updated_at ON CHANGE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_tenant_modified_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenants_updated_at ON public.tenants;
CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.update_tenant_modified_column();

-- ============================================================================
-- 7. SEED DEFAULT TENANT (for existing data)
-- ============================================================================
INSERT INTO public.tenants (id, name, slug, is_active)
VALUES ('00000000-0000-0000-0000-000000000001', 'Empresa Principal', 'empresa-principal', true)
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- 8. ADMIN USER → DEFAULT TENANT AS OWNER
-- ============================================================================
DO $$
DECLARE
  v_user_id UUID;
  v_tenant_id UUID := '00000000-0000-0000-0000-000000000001';
BEGIN
  SELECT id INTO v_user_id FROM public.users WHERE email = 'admin@tdp.local' LIMIT 1;
  IF v_user_id IS NOT NULL THEN
    INSERT INTO public.tenant_users (tenant_id, user_id, role)
    VALUES (v_tenant_id, v_user_id, 'owner')
    ON CONFLICT (tenant_id, user_id) DO NOTHING;
  END IF;
END $$;

-- ============================================================================
-- 9. MIGRATE EXISTING DATA: assign default tenant_id to existing rows
-- ============================================================================
DO $$
DECLARE
  tenn UUID := '00000000-0000-0000-0000-000000000001';
  tbl TEXT;
  cols TEXT[] := ARRAY[
    'accounts_payable', 'bank_accounts', 'bank_initial_balances',
    'cashier_closings', 'cashea_installments',
    'customers', 'couriers', 'sellers',
    'deliveries', 'delivery_zones',
    'envios_nacionales',
    'expense_recipients', 'expenses',
    'income_lines', 'income_payments', 'incomes',
    'inventory_movements',
    'payable_payments',
    'products', 'purchase_lines', 'purchase_order_lines', 'purchase_orders',
    'stock_snapshot_lines', 'stock_snapshots',
    'suppliers',
    'support_tickets', 'support_messages',
    'transferencias_internas_v4',
    'wa_instances', 'wa_conversations', 'wa_messages',
    'fordmac_config', 'fordmac_runs', 'fordmac_run_items', 'fordmac_results',
    'sync_logs', 'daily_rates',
    'employees', 'attendance_logs',
    'sales_lines'
  ];
BEGIN
  FOREACH tbl IN ARRAY cols LOOP
    EXECUTE format('UPDATE public.%I SET tenant_id = %L WHERE tenant_id IS NULL', tbl, tenn);
  END LOOP;
END $$;

-- ============================================================================
-- 10. ADD TENANT_ID TO USERS TABLE (first tenant for each user)
-- ============================================================================
-- Users are global but we track which tenants they belong to via tenant_users.
-- We also add a default_tenant_id for convenience (last active tenant).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'default_tenant_id'
  ) THEN
    ALTER TABLE public.users ADD COLUMN default_tenant_id UUID REFERENCES public.tenants(id);
  END IF;
END $$;

UPDATE public.users SET default_tenant_id = '00000000-0000-0000-0000-000000000001'
WHERE default_tenant_id IS NULL;

-- ============================================================================
-- DONE
-- ============================================================================
