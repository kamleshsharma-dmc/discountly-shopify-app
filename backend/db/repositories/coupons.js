import { query } from "../pool.js";
import {
  currentShop,
  isValidId,
  mapJoinedInfluencer,
  JOIN_INFLUENCER_COLUMNS,
} from "./helpers.js";

function mapCoupon(row, { withInfluencer = false } = {}) {
  if (!row) return null;
  return {
    _id: row.id,
    // populate kiya ho to influencer object, warna sirf id (MongoDB jaisa)
    influencerId: withInfluencer ? mapJoinedInfluencer(row) : row.influencer_id,
    couponCode: row.coupon_code,
    campaignName: row.campaign_name,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    shopifyDiscountId: row.shopify_discount_id,
    campaignConfig: row.campaign_config,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SELECT_WITH_INFLUENCER = `
  SELECT c.*, ${JOIN_INFLUENCER_COLUMNS}
    FROM influencer_coupons c
    LEFT JOIN influencers i ON i.shop = c.shop AND i.id = c.influencer_id`;

export async function createCoupon({
  influencerId,
  couponCode,
  campaignName = "",
  discountType,
  discountValue,
  shopifyDiscountId = null,
  campaignConfig = null,
  status = "Active",
}) {
  const { rows } = await query(
    `INSERT INTO influencer_coupons
       (shop, influencer_id, coupon_code, campaign_name, discount_type,
        discount_value, shopify_discount_id, campaign_config, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      currentShop(),
      influencerId,
      String(couponCode).trim().toUpperCase(),
      String(campaignName || "").trim(),
      discountType,
      discountValue,
      shopifyDiscountId,
      campaignConfig === null || campaignConfig === undefined
        ? null
        : JSON.stringify(campaignConfig),
      status,
    ]
  );
  const coupon = mapCoupon(rows[0]);
  await linkCouponToCampaign(rows[0]);
  return coupon;
}

/**
 * Purana campaign form (BasicDiscountForm -> /influencer-coupons/campaign) bhi
 * naye Campaign module mein dikhe: shopify_discount_id se campaign row bana/jod do.
 */
async function linkCouponToCampaign(row) {
  if (!row?.shopify_discount_id || !String(row.campaign_name || "").trim() || row.campaign_id) return;
  const cfg = row.campaign_config || {};
  const valid = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
  const kind = row.discount_type === "buy_x_get_y" ? "bxgy" : row.discount_type === "free_shipping" ? "free_shipping" : "basic";
  const { rows } = await query(
    `INSERT INTO campaigns (shop, name, status, starts_at, ends_at, discount_kind, discount_config, code_settings,
                            shopify_discount_id, created_by)
     VALUES ($1, $2, 'active', $3, $4, $5, $6, $7, $8, 'Campaign form')
     ON CONFLICT (shop, shopify_discount_id) WHERE shopify_discount_id IS NOT NULL
     DO UPDATE SET name = EXCLUDED.name, updated_at = now()
     RETURNING id`,
    [row.shop, row.campaign_name, valid(cfg.startsAt) || row.created_at, valid(cfg.endsAt), kind,
      JSON.stringify(cfg), JSON.stringify({ style: "legacy", prefix: cfg.codePrefix || "" }), row.shopify_discount_id]
  );
  await query("UPDATE influencer_coupons SET campaign_id = $2 WHERE id = $1", [row.id, rows[0].id]);
}

export async function couponCodeExists(couponCode) {
  const { rowCount } = await query(
    "SELECT 1 FROM influencer_coupons WHERE shop = $1 AND coupon_code = $2 LIMIT 1",
    [currentShop(), String(couponCode).trim().toUpperCase()]
  );
  return rowCount > 0;
}

// Diye gaye codes mein se jo pehle se hain (kisi aur campaign mein)
export async function findExistingCouponCodes(codes, { excludeDiscountId } = {}) {
  if (codes.length === 0) return [];
  const params = [currentShop(), codes.map((c) => String(c).toUpperCase())];
  let sql = `SELECT coupon_code FROM influencer_coupons
              WHERE shop = $1 AND coupon_code = ANY($2::text[])`;
  if (excludeDiscountId) {
    params.push(excludeDiscountId);
    sql += ` AND shopify_discount_id IS DISTINCT FROM $3`;
  }
  const { rows } = await query(sql, params);
  return rows.map((row) => ({ couponCode: row.coupon_code }));
}

export async function findCouponsByDiscountId(
  shopifyDiscountId,
  { withInfluencer = false, order = "DESC" } = {}
) {
  const direction = order === "ASC" ? "ASC" : "DESC";
  const sql = withInfluencer
    ? `${SELECT_WITH_INFLUENCER}
        WHERE c.shop = $1 AND c.shopify_discount_id = $2
        ORDER BY c.created_at ${direction}`
    : `SELECT * FROM influencer_coupons
        WHERE shop = $1 AND shopify_discount_id = $2
        ORDER BY created_at ${direction}`;
  const { rows } = await query(sql, [currentShop(), shopifyDiscountId]);
  return rows.map((row) => mapCoupon(row, { withInfluencer }));
}

export async function findCouponsByInfluencer(influencerId) {
  if (!isValidId(influencerId)) return [];
  const { rows } = await query(
    `SELECT * FROM influencer_coupons
      WHERE shop = $1 AND influencer_id = $2
      ORDER BY created_at DESC`,
    [currentShop(), influencerId]
  );
  return rows.map((row) => mapCoupon(row));
}

export async function listCouponsWithInfluencer() {
  const { rows } = await query(
    `${SELECT_WITH_INFLUENCER}
      WHERE c.shop = $1
      ORDER BY c.created_at DESC`,
    [currentShop()]
  );
  return rows.map((row) => mapCoupon(row, { withInfluencer: true }));
}

export async function updateCampaignCoupons(
  shopifyDiscountId,
  { campaignName, discountValue, campaignConfig }
) {
  const { rowCount } = await query(
    `UPDATE influencer_coupons
        SET campaign_name = $3, discount_value = $4, campaign_config = $5,
            updated_at = now()
      WHERE shop = $1 AND shopify_discount_id = $2`,
    [
      currentShop(),
      shopifyDiscountId,
      campaignName,
      discountValue,
      campaignConfig === null || campaignConfig === undefined
        ? null
        : JSON.stringify(campaignConfig),
    ]
  );
  // Naye Campaign module ka record bhi sync rahe
  const cfg = campaignConfig || {};
  const valid = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
  await query(
    `UPDATE campaigns SET name = $3, discount_config = COALESCE($4, discount_config),
            starts_at = COALESCE($5, starts_at), ends_at = $6, updated_at = now()
      WHERE shop = $1 AND shopify_discount_id = $2`,
    [currentShop(), shopifyDiscountId, campaignName, campaignConfig ? JSON.stringify(campaignConfig) : null,
      valid(cfg.startsAt), valid(cfg.endsAt)]
  );
  return rowCount;
}

export async function deleteCouponsByDiscountIds(discountIds) {
  if (discountIds.length === 0) return 0;
  const { rowCount } = await query(
    `DELETE FROM influencer_coupons
      WHERE shop = $1 AND shopify_discount_id = ANY($2::text[])`,
    [currentShop(), discountIds]
  );
  return rowCount;
}
