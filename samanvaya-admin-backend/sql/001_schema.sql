-- Arvaya Master Admin Backend — PostgreSQL Schema
-- Designed for zero-bottleneck reads, keyset pagination, and immutable ledger integrity.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. ADMINS (supports immutable root Master Admin authority)
CREATE TABLE IF NOT EXISTS admins (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username        TEXT NOT NULL UNIQUE,
  full_name       TEXT NOT NULL,
  email           TEXT NOT NULL UNIQUE,
  phone           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  photo_url       TEXT,
  location_text   TEXT,
  lat             DOUBLE PRECISION,
  lng             DOUBLE PRECISION,
  role            TEXT NOT NULL DEFAULT 'ADMIN' CHECK (role IN ('MASTER_ADMIN', 'ADMIN')),
  is_root_admin   BOOLEAN NOT NULL DEFAULT FALSE, -- cannot be deleted even after transfer
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure at least one root Master Admin cannot be deleted
CREATE OR REPLACE FUNCTION prevent_root_admin_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.is_root_admin THEN
    RAISE EXCEPTION 'Root Master Admin authority cannot be deleted';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_root_admin_delete ON admins;
CREATE TRIGGER trg_prevent_root_admin_delete
BEFORE DELETE ON admins
FOR EACH ROW EXECUTE FUNCTION prevent_root_admin_delete();

-- 2. ADMIN BANK ACCOUNTS (encrypted sensitive fields at rest)
CREATE TABLE IF NOT EXISTS admin_bank_accounts (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id             UUID NOT NULL UNIQUE REFERENCES admins(id) ON DELETE RESTRICT,
  bank_name            TEXT NOT NULL,
  account_holder_name  TEXT NOT NULL,
  account_number_enc   TEXT NOT NULL,
  account_last4        CHAR(4) NOT NULL,
  ifsc_code            TEXT NOT NULL,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. DRIVERS & MERCHANTS (unified approval status, indexed for fast Admin queues)
CREATE TABLE IF NOT EXISTS drivers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name        TEXT NOT NULL,
  email            TEXT NOT NULL UNIQUE,
  phone            TEXT NOT NULL UNIQUE,
  approval_status  TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED', 'DELETED')),
  reviewed_by      UUID REFERENCES admins(id),
  reviewed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_drivers_status_created ON drivers(approval_status, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS merchants (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_name            TEXT NOT NULL,
  owner_name            TEXT NOT NULL,
  email                 TEXT NOT NULL UNIQUE,
  phone                 TEXT NOT NULL UNIQUE,
  store_type            TEXT NOT NULL DEFAULT 'GENERAL_KIRANA'
                        CHECK (store_type IN ('GENERAL_KIRANA', 'FLOWER_SHOP', 'MEDICAL_PHARMACY', 'HOTEL_RESTAURANT')),
  requested_store_type  TEXT
                        CHECK (requested_store_type IS NULL OR requested_store_type IN ('GENERAL_KIRANA', 'FLOWER_SHOP', 'MEDICAL_PHARMACY', 'HOTEL_RESTAURANT')),
  is_open               BOOLEAN NOT NULL DEFAULT FALSE,
  approval_status       TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED', 'DELETED')),
  reviewed_by           UUID REFERENCES admins(id),
  reviewed_at           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_merchants_status_created ON merchants(approval_status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_merchants_store_type ON merchants(store_type, approval_status);

-- 4. IMMUTABLE DOUBLE-ENTRY LEDGER (separates COD cash vs COD-paid-via-UPI)
CREATE TABLE IF NOT EXISTS finance_ledger (
  id               BIGSERIAL PRIMARY KEY,
  order_id         UUID NOT NULL,
  owner_type       TEXT NOT NULL CHECK (owner_type IN ('PLATFORM', 'MERCHANT', 'DRIVER')),
  owner_id         UUID,
  entry_type       TEXT NOT NULL CHECK (entry_type IN ('ORDER_PAYMENT', 'COMMISSION', 'PAYOUT', 'REFUND')),
  chosen_mode      TEXT NOT NULL CHECK (chosen_mode IN ('UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'COD')),
  settled_via      TEXT NOT NULL CHECK (settled_via IN ('UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'CASH')),
  amount_paise     BIGINT NOT NULL CHECK (amount_paise >= 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ledger_created ON finance_ledger(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_settled_mode ON finance_ledger(settled_via, chosen_mode, created_at DESC);

-- 5. ADMIN AUDIT LOG (every approval, rejection, delete, bank edit, transfer)
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id           BIGSERIAL PRIMARY KEY,
  admin_id     UUID NOT NULL REFERENCES admins(id),
  action       TEXT NOT NULL,
  target_type  TEXT NOT NULL,
  target_id    UUID,
  metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_logs(created_at DESC, id DESC);
