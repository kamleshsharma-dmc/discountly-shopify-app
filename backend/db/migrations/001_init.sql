-- Discount Manager: PostgreSQL schema
-- Har business table mein `shop` column hai. Composite foreign keys
-- (shop, influencer_id) yeh pakka karti hain ki ek store ka record
-- kabhi doosre store ke influencer se na jud sake.

-- Installed stores + unke offline access tokens
CREATE TABLE IF NOT EXISTS shops (
  shop                      TEXT PRIMARY KEY,
  access_token              TEXT,
  scope                     TEXT NOT NULL DEFAULT '',
  expires_at                TIMESTAMPTZ,
  refresh_token             TEXT,
  refresh_token_expires_at  TIMESTAMPTZ,
  installed_at              TIMESTAMPTZ,
  uninstalled_at            TIMESTAMPTZ,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS influencers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop            TEXT NOT NULL REFERENCES shops(shop) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  contact_number  TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'Active'
                  CHECK (status IN ('Active', 'Inactive')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop, email),
  UNIQUE (shop, id)
);
CREATE INDEX IF NOT EXISTS influencers_shop_created_idx
  ON influencers (shop, created_at DESC);

CREATE TABLE IF NOT EXISTS influencer_coupons (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop                 TEXT NOT NULL,
  influencer_id        UUID NOT NULL,
  coupon_code          TEXT NOT NULL,
  campaign_name        TEXT NOT NULL DEFAULT '',
  discount_type        TEXT NOT NULL,
  discount_value       NUMERIC(14, 2) NOT NULL,
  shopify_discount_id  TEXT,
  campaign_config      JSONB,
  status               TEXT NOT NULL DEFAULT 'Active'
                       CHECK (status IN ('Active', 'Inactive')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop, coupon_code),
  FOREIGN KEY (shop, influencer_id)
    REFERENCES influencers (shop, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS influencer_coupons_discount_idx
  ON influencer_coupons (shop, shopify_discount_id);
CREATE INDEX IF NOT EXISTS influencer_coupons_influencer_idx
  ON influencer_coupons (shop, influencer_id);

CREATE TABLE IF NOT EXISTS influencer_discount_assignments (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop                 TEXT NOT NULL,
  influencer_id        UUID NOT NULL,
  shopify_discount_id  TEXT NOT NULL,
  discount_code        TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Ek Shopify discount sirf ek influencer ko assign ho sakta hai
  UNIQUE (shop, shopify_discount_id),
  FOREIGN KEY (shop, influencer_id)
    REFERENCES influencers (shop, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS influencer_assignments_influencer_idx
  ON influencer_discount_assignments (shop, influencer_id);
CREATE INDEX IF NOT EXISTS influencer_assignments_code_idx
  ON influencer_discount_assignments (shop, discount_code);

CREATE TABLE IF NOT EXISTS influencer_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop                TEXT NOT NULL,
  influencer_id       UUID NOT NULL,
  shopify_order_id    TEXT NOT NULL,
  order_number        TEXT NOT NULL DEFAULT '',
  order_date          TIMESTAMPTZ NOT NULL,
  order_value         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  currency            TEXT NOT NULL DEFAULT 'INR',
  coupon_code         TEXT NOT NULL,
  order_status        TEXT NOT NULL DEFAULT 'Pending',
  financial_status    TEXT NOT NULL DEFAULT 'PENDING',
  fulfillment_status  TEXT NOT NULL DEFAULT 'UNFULFILLED',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop, influencer_id, shopify_order_id, coupon_code),
  FOREIGN KEY (shop, influencer_id)
    REFERENCES influencers (shop, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS influencer_orders_influencer_idx
  ON influencer_orders (shop, influencer_id, order_date DESC);
CREATE INDEX IF NOT EXISTS influencer_orders_order_idx
  ON influencer_orders (shop, shopify_order_id);

CREATE TABLE IF NOT EXISTS activity_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop         TEXT NOT NULL REFERENCES shops(shop) ON DELETE CASCADE,
  time         TIMESTAMPTZ NOT NULL DEFAULT now(),
  discount_id  TEXT NOT NULL,
  name         TEXT NOT NULL DEFAULT 'Unknown Discount',
  code         TEXT NOT NULL DEFAULT '—',
  success      BOOLEAN NOT NULL DEFAULT false,
  message      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS activity_logs_shop_time_idx
  ON activity_logs (shop, time DESC);
