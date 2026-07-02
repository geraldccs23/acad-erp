-- ============================================================================
-- TDP ERP Core — core_identity Schema
-- Migration: 110-core-identity
-- Layer:     TDP ERP Core (Platform)
-- Schema:    core_identity
-- Domain:    Authentication, user identity, RBAC
-- ============================================================================
-- Ejecutar en orden: 000-base → 110-core-identity → ...
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. SCHEMA
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS core_identity;

-- ============================================================================
-- 2. EXTENSIONS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 3. TABLES
-- ============================================================================

-- 3.1 Users — identity of persons operating the platform
CREATE TABLE IF NOT EXISTS core_identity.users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  email           TEXT NOT NULL,
  password_hash   TEXT,
  name            TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_users_email UNIQUE (email)
);

CREATE INDEX IF NOT EXISTS idx_users_organization_id ON core_identity.users (organization_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON core_identity.users (email);
CREATE INDEX IF NOT EXISTS idx_users_active ON core_identity.users (is_active) WHERE is_active = true;

-- 3.2 Roles — collections of permissions, scoped to an organization
CREATE TABLE IF NOT EXISTS core_identity.roles (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  name            TEXT NOT NULL,
  description     TEXT,
  is_system       BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_roles_org_name UNIQUE (organization_id, name)
);

CREATE INDEX IF NOT EXISTS idx_roles_organization_id ON core_identity.roles (organization_id);

-- 3.3 Permissions — atomic permission codes, global to the system
CREATE TABLE IF NOT EXISTS core_identity.permissions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL,
  description TEXT,
  group_name  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_permissions_code UNIQUE (code)
);

CREATE INDEX IF NOT EXISTS idx_permissions_code ON core_identity.permissions (code);
CREATE INDEX IF NOT EXISTS idx_permissions_group ON core_identity.permissions (group_name);

-- 3.4 User-Role Assignment — many-to-many
CREATE TABLE IF NOT EXISTS core_identity.user_roles (
  user_id         UUID NOT NULL REFERENCES core_identity.users(id) ON DELETE CASCADE,
  role_id         UUID NOT NULL REFERENCES core_identity.roles(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL,
  granted_by      UUID REFERENCES core_identity.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON core_identity.user_roles (user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON core_identity.user_roles (role_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_org ON core_identity.user_roles (organization_id);

-- 3.5 Sessions — active user sessions
CREATE TABLE IF NOT EXISTS core_identity.sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES core_identity.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL,
  token_hash      TEXT NOT NULL,
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_sessions_token_hash UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON core_identity.sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_org ON core_identity.sessions (organization_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON core_identity.sessions (expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_active ON core_identity.sessions (user_id, expires_at) WHERE revoked_at IS NULL;

-- 3.6 API Tokens — service-to-service and machine auth
CREATE TABLE IF NOT EXISTS core_identity.api_tokens (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  name            TEXT NOT NULL,
  token_hash      TEXT NOT NULL,
  permissions     TEXT[],
  last_used_at    TIMESTAMPTZ,
  expires_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_api_tokens_token_hash UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS idx_api_tokens_org ON core_identity.api_tokens (organization_id);
CREATE INDEX IF NOT EXISTS idx_api_tokens_expires ON core_identity.api_tokens (expires_at);

COMMIT;
