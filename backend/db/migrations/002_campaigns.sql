-- Campaign parent records. All records are scoped to the authenticated Shopify shop.
CREATE TABLE IF NOT EXISTS campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop TEXT NOT NULL REFERENCES shops(shop) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  campaign_type TEXT NOT NULL DEFAULT 'influencer',
  status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Scheduled', 'Active', 'Paused', 'Completed')),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  discount_type TEXT NOT NULL,
  discount_value NUMERIC(14,2) NOT NULL CHECK (discount_value > 0),
  applies_to TEXT NOT NULL DEFAULT 'all'
    CHECK (applies_to IN ('all', 'collections', 'products')),
  collection_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  influencer_ids UUID[] NOT NULL DEFAULT '{}',
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop, id)
);
CREATE INDEX IF NOT EXISTS campaigns_shop_created_idx
  ON campaigns (shop, created_at DESC);
CREATE INDEX IF NOT EXISTS campaigns_shop_status_idx
  ON campaigns (shop, status);
