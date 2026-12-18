-- Discountly campaign platform (Product Enhancement Blueprint)
-- Campaign ko parent module banata hai:
--   CAMPAIGN -> INFLUENCERS -> UNIQUE DISCOUNT CODES -> PERFORMANCE + ACTIVATE/DEACTIVATE
-- Purana data safe rehta hai: existing coupons se campaigns apne aap ban jaate hain (backfill neeche).

-- ---------- shops ----------
ALTER TABLE shops ADD COLUMN IF NOT EXISTS shop_name TEXT;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS currency TEXT;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS settings JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ---------- staff users + roles (permissions) ----------
CREATE TABLE IF NOT EXISTS app_users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop             TEXT NOT NULL REFERENCES shops(shop) ON DELETE CASCADE,
  shopify_user_id  TEXT NOT NULL,
  name             TEXT NOT NULL DEFAULT '',
  email            TEXT NOT NULL DEFAULT '',
  role             TEXT NOT NULL DEFAULT 'manager'
                   CHECK (role IN ('owner', 'admin', 'manager', 'viewer')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop, shopify_user_id)
);

-- ---------- influencer profile fields ----------
ALTER TABLE influencers ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT '';
ALTER TABLE influencers ADD COLUMN IF NOT EXISTS handle TEXT NOT NULL DEFAULT '';
ALTER TABLE influencers ADD COLUMN IF NOT EXISTS profile_url TEXT NOT NULL DEFAULT '';
ALTER TABLE influencers ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';
ALTER TABLE influencers ADD COLUMN IF NOT EXISTS portal_token TEXT;
ALTER TABLE influencers ADD COLUMN IF NOT EXISTS portal_enabled BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS influencers_portal_token_uq ON influencers (portal_token) WHERE portal_token IS NOT NULL;

-- ---------- campaigns (parent module) ----------
-- Ek campaign = ek Shopify code discount (shared discount rule) + har influencer ka apna redeem code.
CREATE TABLE IF NOT EXISTS campaigns (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop                 TEXT NOT NULL REFERENCES shops(shop) ON DELETE CASCADE,
  name                 TEXT NOT NULL,
  description          TEXT NOT NULL DEFAULT '',
  campaign_type        TEXT NOT NULL DEFAULT 'influencer',
  status               TEXT NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft', 'scheduled', 'active', 'paused', 'completed')),
  starts_at            TIMESTAMPTZ NOT NULL,
  ends_at              TIMESTAMPTZ,
  discount_kind        TEXT NOT NULL DEFAULT 'basic'
                       CHECK (discount_kind IN ('basic', 'bxgy', 'free_shipping')),
  discount_config      JSONB NOT NULL DEFAULT '{}'::jsonb,
  code_settings        JSONB NOT NULL DEFAULT '{}'::jsonb,
  shopify_discount_id  TEXT,
  shopify_status       TEXT,
  last_error           TEXT,
  created_by           TEXT NOT NULL DEFAULT '',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS campaigns_shop_discount_uq
  ON campaigns (shop, shopify_discount_id) WHERE shopify_discount_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS campaigns_shop_status_idx ON campaigns (shop, status, created_at DESC);

-- ---------- coupons: campaign link, Shopify redeem code id, commission ----------
ALTER TABLE influencer_coupons ADD COLUMN IF NOT EXISTS campaign_id UUID;
ALTER TABLE influencer_coupons ADD COLUMN IF NOT EXISTS redeem_code_id TEXT;
ALTER TABLE influencer_coupons ADD COLUMN IF NOT EXISTS commission_type TEXT NOT NULL DEFAULT 'none';
ALTER TABLE influencer_coupons ADD COLUMN IF NOT EXISTS commission_value NUMERIC(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE influencer_coupons ADD COLUMN IF NOT EXISTS last_error TEXT;
ALTER TABLE influencer_coupons ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ;

DO $$
BEGIN
  ALTER TABLE influencer_coupons DROP CONSTRAINT IF EXISTS influencer_coupons_status_check;
  ALTER TABLE influencer_coupons ADD CONSTRAINT influencer_coupons_status_check
    CHECK (status IN ('Draft', 'Scheduled', 'Active', 'Inactive', 'Expired', 'Failed'));
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'influencer_coupons_commission_type_check') THEN
    ALTER TABLE influencer_coupons ADD CONSTRAINT influencer_coupons_commission_type_check
      CHECK (commission_type IN ('none', 'percentage', 'fixed_per_order'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'influencer_coupons_campaign_fk') THEN
    ALTER TABLE influencer_coupons ADD CONSTRAINT influencer_coupons_campaign_fk
      FOREIGN KEY (shop, campaign_id) REFERENCES campaigns (shop, id) ON DELETE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS influencer_coupons_campaign_idx ON influencer_coupons (shop, campaign_id);

-- ---------- orders: attribution details ----------
ALTER TABLE influencer_orders ADD COLUMN IF NOT EXISTS campaign_id UUID;
ALTER TABLE influencer_orders ADD COLUMN IF NOT EXISTS coupon_id UUID;
-- net sales = subtotal after discounts & refunds (tax/shipping ke bina), shop currency
ALTER TABLE influencer_orders ADD COLUMN IF NOT EXISTS net_sales NUMERIC(14, 2);
ALTER TABLE influencer_orders ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE influencer_orders ADD COLUMN IF NOT EXISTS shop_currency TEXT;
ALTER TABLE influencer_orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS influencer_orders_campaign_idx ON influencer_orders (shop, campaign_id, order_date);

-- ---------- bulk jobs (async, persisted, no cron) ----------
CREATE TABLE IF NOT EXISTS bulk_jobs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop         TEXT NOT NULL REFERENCES shops(shop) ON DELETE CASCADE,
  job_type     TEXT NOT NULL CHECK (job_type IN ('publish', 'activate', 'deactivate', 'delete', 'sync', 'update_rules', 'import_orders')),
  status       TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'partial', 'failed', 'cancelled')),
  campaign_id  UUID,
  total        INTEGER NOT NULL DEFAULT 0,
  succeeded    INTEGER NOT NULL DEFAULT 0,
  failed       INTEGER NOT NULL DEFAULT 0,
  params       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by   TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at   TIMESTAMPTZ,
  finished_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS bulk_jobs_queue_idx ON bulk_jobs (status, created_at);
CREATE INDEX IF NOT EXISTS bulk_jobs_shop_idx ON bulk_jobs (shop, created_at DESC);

CREATE TABLE IF NOT EXISTS bulk_job_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id      UUID NOT NULL REFERENCES bulk_jobs(id) ON DELETE CASCADE,
  coupon_id   UUID,
  label       TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed', 'skipped')),
  error       TEXT,
  retryable   BOOLEAN NOT NULL DEFAULT true,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bulk_job_items_job_idx ON bulk_job_items (job_id, status);

-- ---------- audit trail: existing activity_logs ko extend ----------
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS actor TEXT NOT NULL DEFAULT 'System';
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT 'discount_status_changed';
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'discount';
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS entity_id TEXT;
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT 'success';
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS affected_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS details JSONB NOT NULL DEFAULT '{}'::jsonb;
UPDATE activity_logs SET outcome = CASE WHEN success THEN 'success' ELSE 'failed' END WHERE action = 'discount_status_changed';
CREATE INDEX IF NOT EXISTS activity_logs_entity_idx ON activity_logs (shop, entity_type, entity_id);

-- ---------- templates + notifications ----------
CREATE TABLE IF NOT EXISTS campaign_templates (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop        TEXT NOT NULL REFERENCES shops(shop) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  config      JSONB NOT NULL,
  created_by  TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop        TEXT NOT NULL REFERENCES shops(shop) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  message     TEXT NOT NULL DEFAULT '',
  link        TEXT NOT NULL DEFAULT '',
  dedupe_key  TEXT,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_uq ON notifications (shop, dedupe_key) WHERE dedupe_key IS NOT NULL;

-- ---------- backfill: existing campaign coupons -> campaigns ----------
-- Purane coupons (ek shopify_discount_id = ek campaign) se campaign rows banti hain.
DO $$
DECLARE
  r RECORD;
  cfg JSONB;
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_kind TEXT;
  v_id UUID;
BEGIN
  FOR r IN
    SELECT DISTINCT ON (c.shop, c.shopify_discount_id)
           c.shop, c.shopify_discount_id, c.campaign_name, c.campaign_config, c.discount_type, c.created_at
      FROM influencer_coupons c
     WHERE c.shopify_discount_id IS NOT NULL
       AND c.campaign_id IS NULL
       AND btrim(c.campaign_name) <> ''
     ORDER BY c.shop, c.shopify_discount_id, c.campaign_config IS NULL, c.created_at
  LOOP
    cfg := COALESCE(r.campaign_config, '{}'::jsonb);
    BEGIN
      v_start := NULLIF(cfg->>'startsAt', '')::timestamptz;
    EXCEPTION WHEN others THEN v_start := NULL;
    END;
    BEGIN
      v_end := NULLIF(cfg->>'endsAt', '')::timestamptz;
    EXCEPTION WHEN others THEN v_end := NULL;
    END;
    v_kind := CASE r.discount_type WHEN 'buy_x_get_y' THEN 'bxgy' WHEN 'free_shipping' THEN 'free_shipping' ELSE 'basic' END;

    INSERT INTO campaigns (shop, name, status, starts_at, ends_at, discount_kind, discount_config,
                           code_settings, shopify_discount_id, created_by, created_at)
    VALUES (r.shop, r.campaign_name,
            CASE WHEN v_end IS NOT NULL AND v_end <= now() THEN 'completed' ELSE 'active' END,
            COALESCE(v_start, r.created_at), v_end, v_kind, cfg,
            jsonb_build_object('prefix', COALESCE(cfg->>'codePrefix', ''), 'style', 'legacy'),
            r.shopify_discount_id, 'Imported', r.created_at)
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      SELECT id INTO v_id FROM campaigns WHERE shop = r.shop AND shopify_discount_id = r.shopify_discount_id;
    END IF;

    UPDATE influencer_coupons SET campaign_id = v_id
     WHERE shop = r.shop AND shopify_discount_id = r.shopify_discount_id AND campaign_id IS NULL;
  END LOOP;
END $$;

-- Past orders ko unke coupon/campaign se jodo
UPDATE influencer_orders o
   SET coupon_id = c.id, campaign_id = c.campaign_id
  FROM influencer_coupons c
 WHERE o.coupon_id IS NULL AND c.shop = o.shop AND c.coupon_code = o.coupon_code;

-- Ek campaign mein ek influencer ka sirf ek code (confirmed scope).
-- Agar purane data mein duplicate hon to index skip hota hai (app code phir bhi yeh rule check karta hai).
DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS influencer_coupons_one_per_campaign_uq
    ON influencer_coupons (shop, campaign_id, influencer_id) WHERE campaign_id IS NOT NULL;
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Existing data has more than one code per influencer in a campaign; unique index skipped.';
END $$;
