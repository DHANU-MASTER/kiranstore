-- Arvaya Customer Backend — PostgreSQL Schema

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS customers (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name      TEXT NOT NULL,
  email          TEXT UNIQUE,
  phone          TEXT NOT NULL UNIQUE,
  photo_url      TEXT,
  location_text  TEXT,
  lat            DOUBLE PRECISION,
  lng            DOUBLE PRECISION,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id   UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL,
  photo_url     TEXT,
  price_paise   BIGINT NOT NULL CHECK (price_paise >= 0),
  stock_qty     INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_store_items_merchant ON store_items(merchant_id, is_active);

CREATE TABLE IF NOT EXISTS orders (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id            UUID NOT NULL REFERENCES customers(id),
  merchant_id            UUID NOT NULL,
  driver_id              UUID,
  status                 TEXT NOT NULL DEFAULT 'ORDERED'
                         CHECK (status IN ('ORDERED', 'ORDER_PACKED', 'DRIVER_ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  chosen_payment_mode    TEXT NOT NULL CHECK (chosen_payment_mode IN ('UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'COD')),
  settled_via            TEXT CHECK (settled_via IN ('UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'CASH')),
  payment_gateway_ref    TEXT,
  delivery_otp_hash      TEXT,
  subtotal_paise         BIGINT NOT NULL CHECK (subtotal_paise >= 0),
  delivery_fee_paise     BIGINT NOT NULL CHECK (delivery_fee_paise >= 0),
  discount_paise         BIGINT NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  total_paise            BIGINT NOT NULL CHECK (total_paise >= 0),
  delivery_location      TEXT NOT NULL,
  cancel_deadline_at     TIMESTAMPTZ NOT NULL,
  promised_delivery_at   TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created ON orders(customer_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_orders_loyalty ON orders(customer_id, merchant_id, status);

CREATE TABLE IF NOT EXISTS order_items (
  id          BIGSERIAL PRIMARY KEY,
  order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id     UUID NOT NULL REFERENCES store_items(id),
  quantity    INT NOT NULL CHECK (quantity > 0),
  unit_paise  BIGINT NOT NULL CHECK (unit_paise >= 0)
);
