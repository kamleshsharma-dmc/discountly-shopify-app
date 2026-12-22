import { query } from "../pool.js";
import { currentShop, isValidId } from "./helpers.js";

export function mapCampaign(row) {
  if (!row) return null;
  return {
    id: row.id,
    shop: row.shop,
    name: row.name,
    description: row.description,
    campaignType: row.campaign_type,
    status: row.status,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    discountKind: row.discount_kind,
    discountConfig: row.discount_config,
    codeSettings: row.code_settings,
    shopifyDiscountId: row.shopify_discount_id,
    shopifyStatus: row.shopify_status,
    lastError: row.last_error,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCode(row) {
  return {
    id: row.id,
    code: row.coupon_code,
    status: row.status,
    campaignId: row.campaign_id,
    campaignName: row.campaign_name ?? row.campaign_label,
    influencerId: row.influencer_id,
    influencerName: row.influencer_name,
    influencerHandle: row.influencer_handle,
    shopifyDiscountId: row.shopify_discount_id,
    inShopify: Boolean(row.shopify_discount_id),
    // Sync ke baad koi badlav nahi hua to dobara sync ki zaroorat nahi
    synced: Boolean(row.last_synced_at && row.updated_at && new Date(row.last_synced_at) >= new Date(row.updated_at)),
    commissionType: row.commission_type,
    commissionValue: row.commission_value,
    lastError: row.last_error,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    createdAt: row.created_at,
    orders: row.orders ?? 0,
    revenue: row.revenue ?? 0,
    discount: row.discount ?? 0,
    commission: row.commission ?? 0,
  };
}

export async function getCampaign(id, shop = currentShop()) {
  if (!isValidId(id)) return null;
  const { rows } = await query("SELECT * FROM campaigns WHERE shop = $1 AND id = $2", [shop, id]);
  return mapCampaign(rows[0]);
}

export async function getCampaignByDiscountId(shopifyDiscountId, shop = currentShop()) {
  const { rows } = await query("SELECT * FROM campaigns WHERE shop = $1 AND shopify_discount_id = $2", [shop, shopifyDiscountId]);
  return mapCampaign(rows[0]);
}

export async function insertCampaign(client, shop, c) {
  const { rows } = await client.query(
    `INSERT INTO campaigns (shop, name, description, campaign_type, status, starts_at, ends_at,
                            discount_kind, discount_config, code_settings, created_by)
     VALUES ($1, $2, $3, $4, 'draft', $5, $6, $7, $8, $9, $10) RETURNING *`,
    [shop, c.name, c.description || "", c.campaignType || "influencer", c.startsAt, c.endsAt || null,
      c.discountKind, JSON.stringify(c.discountConfig || {}), JSON.stringify(c.codeSettings || {}), c.createdBy || ""]
  );
  return mapCampaign(rows[0]);
}

export async function updateCampaignRow(id, fields, shop = currentShop()) {
  const map = {
    name: "name", description: "description", campaignType: "campaign_type", status: "status",
    startsAt: "starts_at", endsAt: "ends_at", discountKind: "discount_kind", discountConfig: "discount_config",
    codeSettings: "code_settings", shopifyDiscountId: "shopify_discount_id", shopifyStatus: "shopify_status", lastError: "last_error",
  };
  const sets = [];
  const params = [shop, id];
  for (const [key, col] of Object.entries(map)) {
    if (fields[key] === undefined) continue;
    const v = ["discountConfig", "codeSettings"].includes(key) ? JSON.stringify(fields[key]) : fields[key];
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  }
  if (!sets.length) return getCampaign(id, shop);
  const { rows } = await query(
    `UPDATE campaigns SET ${sets.join(", ")}, updated_at = now() WHERE shop = $1 AND id = $2 RETURNING *`,
    params
  );
  return mapCampaign(rows[0]);
}

/** Campaign ke codes + influencer + performance */
export async function listCampaignCodes(campaignId, shop = currentShop()) {
  const { rows } = await query(
    `SELECT c.*, i.name AS influencer_name, i.handle AS influencer_handle, i.email AS influencer_email,
            cp.starts_at, cp.ends_at, cp.name AS campaign_name,
            COALESCE(s.orders, 0) AS orders, COALESCE(s.revenue, 0) AS revenue,
            COALESCE(s.discount, 0) AS discount, COALESCE(s.commission, 0) AS commission
       FROM influencer_coupons c
       JOIN influencers i ON i.shop = c.shop AND i.id = c.influencer_id
       JOIN campaigns cp ON cp.id = c.campaign_id
       LEFT JOIN (${ORDER_STATS_SQL}) s ON s.coupon_id = c.id
      WHERE c.shop = $1 AND c.campaign_id = $2
      ORDER BY i.name`,
    [shop, campaignId]
  );
  return rows.map(mapCode);
}

/** Per-coupon order stats. Cancelled orders excluded. Revenue = net_sales (fallback: order_value). */
export const ORDER_STATS_SQL = `
  SELECT o.coupon_id,
         count(DISTINCT o.shopify_order_id)::int AS orders,
         COALESCE(sum(COALESCE(o.net_sales, o.order_value)), 0) AS revenue,
         COALESCE(sum(o.discount_amount), 0) AS discount,
         COALESCE(sum(CASE WHEN cc.commission_type = 'percentage' THEN COALESCE(o.net_sales, o.order_value) * cc.commission_value / 100
                           WHEN cc.commission_type = 'fixed_per_order' THEN cc.commission_value ELSE 0 END), 0) AS commission,
         max(o.order_date) AS last_order_at
    FROM influencer_orders o
    JOIN influencer_coupons cc ON cc.id = o.coupon_id
   WHERE o.cancelled_at IS NULL AND upper(o.order_status) <> 'CANCELLED'
   GROUP BY o.coupon_id`;

/** Campaign ka status time ke hisaab se (cron ke bina, request par) */
export async function refreshTimeStatuses(shop = currentShop()) {
  await query(
    `UPDATE campaigns SET status = 'active', updated_at = now()
      WHERE shop = $1 AND status = 'scheduled' AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())`,
    [shop]
  );
  await query(
    `UPDATE influencer_coupons c SET status = 'Active', updated_at = now()
       FROM campaigns cp
      WHERE c.shop = $1 AND cp.id = c.campaign_id AND c.status = 'Scheduled' AND cp.status = 'active'`,
    [shop]
  );
  const { rows } = await query(
    `UPDATE campaigns SET status = 'completed', updated_at = now()
      WHERE shop = $1 AND status IN ('active', 'scheduled', 'paused') AND ends_at IS NOT NULL AND ends_at <= now()
      RETURNING id`,
    [shop]
  );
  if (rows.length) {
    await query(
      `UPDATE influencer_coupons SET status = 'Expired', updated_at = now()
        WHERE shop = $1 AND campaign_id = ANY($2::uuid[]) AND status IN ('Active', 'Scheduled')`,
      [shop, rows.map((r) => r.id)]
    );
  }
}
