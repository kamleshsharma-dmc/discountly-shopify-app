-- Bulk "Sync" ne code ko Shopify se aakhri baar kab padha.
-- Code "synced" tab maana jaata hai jab last_synced_at >= updated_at (sync ke baad koi badlav nahi hua).
ALTER TABLE influencer_coupons ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;
