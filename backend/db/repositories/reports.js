import { query } from "../pool.js";

/**
 * Reporting definitions — dashboard, reports aur profiles sab yahi use karte hain,
 * taaki totals hamesha underlying order records se match karein:
 *   Orders     = distinct non-cancelled orders jin par Discountly code laga
 *   Revenue    = net sales (discount + refund ke baad, tax/shipping ke bina), shop currency
 *   Discount   = Discountly codes se diya gaya discount
 *   Commission = har code ke commission rule se (percentage of revenue / fixed per order)
 */

function orderCte(shop, f = {}) {
  const params = [shop];
  const where = ["o.shop = $1", "o.cancelled_at IS NULL", "upper(o.order_status) <> 'CANCELLED'"];
  const add = (sql, v) => { params.push(v); where.push(sql.replace("?", `$${params.length}`)); };
  if (f.from) add("o.order_date >= ?", f.from);
  if (f.to) add("o.order_date <= ?", f.to);
  if (f.campaignId) add("o.campaign_id = ?::uuid", f.campaignId);
  if (f.influencerId) add("o.influencer_id = ?::uuid", f.influencerId);
  const cte = `fo AS (
    SELECT o.*, COALESCE(o.net_sales, o.order_value) AS revenue_value,
           CASE WHEN c.commission_type = 'percentage' THEN COALESCE(o.net_sales, o.order_value) * c.commission_value / 100
                WHEN c.commission_type = 'fixed_per_order' THEN c.commission_value ELSE 0 END AS commission
      FROM influencer_orders o
      LEFT JOIN influencer_coupons c ON c.id = o.coupon_id
     WHERE ${where.join(" AND ")})`;
  return { cte, params };
}

const AGG = `count(DISTINCT shopify_order_id)::int AS orders, COALESCE(sum(revenue_value), 0) AS revenue,
             COALESCE(sum(discount_amount), 0) AS discount, COALESCE(sum(commission), 0) AS commission`;

export async function summary(shop, f = {}) {
  const { cte, params } = orderCte(shop, f);
  const totals = (await query(`WITH ${cte} SELECT ${AGG} FROM fo`, params)).rows[0];
  const counts = (await query(
    `SELECT
       (SELECT count(*) FROM campaigns WHERE shop = $1)::int AS total_campaigns,
       (SELECT count(*) FROM campaigns WHERE shop = $1 AND status = 'active')::int AS active_campaigns,
       (SELECT count(*) FROM influencers WHERE shop = $1)::int AS total_influencers,
       (SELECT count(*) FROM influencer_coupons WHERE shop = $1 AND status = 'Active')::int AS active_codes,
       (SELECT count(*) FROM influencer_coupons WHERE shop = $1)::int AS total_codes`,
    [shop]
  )).rows[0];
  return { ...counts, ...totals };
}

export async function campaignPerformance(shop, f = {}) {
  const { cte, params } = orderCte(shop, { ...f, campaignId: undefined });
  const where = ["cp.shop = $1"];
  if (f.campaignId) { params.push(f.campaignId); where.push(`cp.id = $${params.length}::uuid`); }
  if (f.status) { params.push(f.status); where.push(`cp.status = $${params.length}`); }
  if (f.search) { params.push(`%${f.search}%`); where.push(`cp.name ILIKE $${params.length}`); }
  const { rows } = await query(
    `WITH ${cte}, agg AS (SELECT campaign_id, ${AGG} FROM fo GROUP BY campaign_id)
     SELECT cp.id, cp.name, cp.status, cp.campaign_type, cp.discount_kind, cp.starts_at, cp.ends_at, cp.created_at,
            (SELECT count(DISTINCT influencer_id) FROM influencer_coupons c WHERE c.campaign_id = cp.id)::int AS influencers,
            (SELECT count(*) FROM influencer_coupons c WHERE c.campaign_id = cp.id)::int AS codes,
            (SELECT count(*) FROM influencer_coupons c WHERE c.campaign_id = cp.id AND c.status = 'Active')::int AS active_codes,
            COALESCE(a.orders, 0) AS orders, COALESCE(a.revenue, 0) AS revenue,
            COALESCE(a.discount, 0) AS discount, COALESCE(a.commission, 0) AS commission
       FROM campaigns cp LEFT JOIN agg a ON a.campaign_id = cp.id
      WHERE ${where.join(" AND ")}
      ORDER BY cp.created_at DESC`,
    params
  );
  return rows;
}

export async function influencerPerformance(shop, f = {}) {
  const { cte, params } = orderCte(shop, f);
  const extra = [];
  if (f.campaignId) { params.push(f.campaignId); extra.push(`EXISTS (SELECT 1 FROM influencer_coupons x WHERE x.influencer_id = i.id AND x.campaign_id = $${params.length}::uuid)`); }
  if (f.influencerId) { params.push(f.influencerId); extra.push(`i.id = $${params.length}::uuid`); }
  const { rows } = await query(
    `WITH ${cte}, agg AS (SELECT influencer_id, ${AGG} FROM fo GROUP BY influencer_id)
     SELECT i.id, i.name, i.email, i.handle, i.platform, i.status,
            (SELECT count(DISTINCT campaign_id) FROM influencer_coupons c WHERE c.influencer_id = i.id AND c.campaign_id IS NOT NULL)::int AS campaigns,
            (SELECT count(*) FROM influencer_coupons c WHERE c.influencer_id = i.id)::int AS codes,
            COALESCE(a.orders, 0) AS orders, COALESCE(a.revenue, 0) AS revenue,
            COALESCE(a.discount, 0) AS discount, COALESCE(a.commission, 0) AS commission
       FROM influencers i LEFT JOIN agg a ON a.influencer_id = i.id
      WHERE i.shop = $1 ${extra.length ? `AND ${extra.join(" AND ")}` : ""}
      ORDER BY COALESCE(a.revenue, 0) DESC, i.name`,
    params
  );
  return rows;
}

export async function codePerformance(shop, f = {}) {
  const { cte, params } = orderCte(shop, f);
  const where = ["c.shop = $1"];
  if (f.campaignId) { params.push(f.campaignId); where.push(`c.campaign_id = $${params.length}::uuid`); }
  if (f.influencerId) { params.push(f.influencerId); where.push(`c.influencer_id = $${params.length}::uuid`); }
  if (f.codeStatus) { params.push(f.codeStatus); where.push(`c.status = $${params.length}`); }
  const { rows } = await query(
    `WITH ${cte}, agg AS (SELECT coupon_id, ${AGG}, max(order_date) AS last_order_at FROM fo GROUP BY coupon_id)
     SELECT c.id, c.coupon_code AS code, c.status, c.campaign_id, COALESCE(cp.name, c.campaign_name) AS campaign_name,
            c.influencer_id, i.name AS influencer_name,
            COALESCE(a.orders, 0) AS orders, COALESCE(a.revenue, 0) AS revenue, COALESCE(a.discount, 0) AS discount,
            COALESCE(a.commission, 0) AS commission, a.last_order_at
       FROM influencer_coupons c
       JOIN influencers i ON i.shop = c.shop AND i.id = c.influencer_id
       LEFT JOIN campaigns cp ON cp.id = c.campaign_id
       LEFT JOIN agg a ON a.coupon_id = c.id
      WHERE ${where.join(" AND ")}
      ORDER BY COALESCE(a.revenue, 0) DESC, c.coupon_code`,
    params
  );
  return rows;
}

export async function trends(shop, f = {}) {
  const to = f.to ? new Date(f.to) : new Date();
  const from = f.from ? new Date(f.from) : new Date(to.getTime() - 29 * 86400000);
  const { cte, params } = orderCte(shop, { ...f, from: from.toISOString(), to: to.toISOString() });
  params.push(from.toISOString(), to.toISOString());
  const a = params.length - 1;
  const { rows } = await query(
    `WITH ${cte},
     days AS (SELECT generate_series(date_trunc('day', $${a}::timestamptz), date_trunc('day', $${a + 1}::timestamptz), interval '1 day') AS day)
     SELECT to_char(days.day, 'YYYY-MM-DD') AS date,
            count(DISTINCT fo.shopify_order_id)::int AS orders,
            COALESCE(sum(fo.revenue_value), 0) AS revenue,
            COALESCE(sum(fo.discount_amount), 0) AS discount
       FROM days LEFT JOIN fo ON date_trunc('day', fo.order_date) = days.day
      GROUP BY days.day ORDER BY days.day`,
    params
  );
  return rows;
}

/** Orders list — wahi orders jo "Orders" count mein gine jaate hain (non-cancelled), campaign/influencer filter ke saath */
export async function orderList(shop, f = {}) {
  const { cte, params } = orderCte(shop, f);
  const { rows } = await query(
    `WITH ${cte}
     SELECT fo.id, fo.shopify_order_id, fo.order_number, fo.order_date, fo.coupon_code, fo.financial_status,
            fo.revenue_value AS revenue, COALESCE(fo.discount_amount, 0) AS discount, fo.commission,
            fo.campaign_id, cp.name AS campaign_name, fo.influencer_id, i.name AS influencer_name
       FROM fo
       LEFT JOIN campaigns cp ON cp.id = fo.campaign_id
       LEFT JOIN influencers i ON i.id = fo.influencer_id
      ORDER BY fo.order_date DESC
      LIMIT 500`,
    params
  );
  return rows;
}

// Dashboard alerts ke thresholds
const ENDING_SOON_DAYS = 7;
const ZERO_USAGE_DAYS = 3;
const STALE_DAYS = 7;
const ALERT_LIMIT = 10;

/**
 * Dashboard "Alerts": ending soon, unused codes, failed code operations
 * aur campaigns jinhe attention chahiye. Har list max ALERT_LIMIT rows, total alag se.
 */
export async function alerts(shop) {
  const zeroUsageWhere = `
      FROM influencer_coupons c JOIN campaigns cp ON cp.id = c.campaign_id
      LEFT JOIN influencers i ON i.shop = c.shop AND i.id = c.influencer_id
     WHERE c.shop = $1 AND c.status = 'Active'
       AND GREATEST(cp.starts_at, c.created_at) < now() - interval '${ZERO_USAGE_DAYS} days'
       AND NOT EXISTS (SELECT 1 FROM influencer_orders o WHERE o.coupon_id = c.id)`;

  const [endingSoon, zeroUsage, zeroUsageCount, failedCodes, failedCodeCount, failedJobs, attention] = await Promise.all([
    query(`SELECT cp.id, cp.name, cp.status, cp.ends_at,
                  (SELECT count(*)::int FROM influencer_coupons c WHERE c.campaign_id = cp.id AND c.status = 'Active') AS active_codes
             FROM campaigns cp
            WHERE cp.shop = $1 AND cp.status IN ('active', 'scheduled')
              AND cp.ends_at BETWEEN now() AND now() + interval '${ENDING_SOON_DAYS} days'
            ORDER BY cp.ends_at LIMIT ${ALERT_LIMIT}`, [shop]),
    query(`SELECT c.id, c.coupon_code AS code, cp.id AS campaign_id, cp.name AS campaign_name,
                  i.name AS influencer_name, GREATEST(cp.starts_at, c.created_at) AS live_since
             ${zeroUsageWhere}
            ORDER BY live_since LIMIT ${ALERT_LIMIT}`, [shop]),
    query(`SELECT count(*)::int AS n ${zeroUsageWhere}`, [shop]),
    query(`SELECT c.id, c.coupon_code AS code, c.last_error, c.updated_at, cp.id AS campaign_id, cp.name AS campaign_name
             FROM influencer_coupons c LEFT JOIN campaigns cp ON cp.id = c.campaign_id
            WHERE c.shop = $1 AND c.status = 'Failed'
            ORDER BY c.updated_at DESC LIMIT ${ALERT_LIMIT}`, [shop]),
    query(`SELECT count(*)::int AS n FROM influencer_coupons WHERE shop = $1 AND status = 'Failed'`, [shop]),
    query(`SELECT j.id, j.job_type, j.status, j.failed, j.total, j.created_at, cp.id AS campaign_id, cp.name AS campaign_name
             FROM bulk_jobs j LEFT JOIN campaigns cp ON cp.id = j.campaign_id
            WHERE j.shop = $1 AND j.status IN ('partial', 'failed') AND j.created_at > now() - interval '7 days'
            ORDER BY j.created_at DESC LIMIT ${ALERT_LIMIT}`, [shop]),
    // Ek campaign ke saare issues; reasons array mein
    query(`WITH stats AS (
             SELECT cp.id, cp.name, cp.status, cp.last_error, cp.created_at, cp.updated_at, cp.starts_at,
                    count(c.id)::int AS codes,
                    count(c.id) FILTER (WHERE c.status = 'Active')::int AS active_codes,
                    count(c.id) FILTER (WHERE c.status = 'Failed')::int AS failed_codes
               FROM campaigns cp LEFT JOIN influencer_coupons c ON c.campaign_id = cp.id
              WHERE cp.shop = $1 AND cp.status <> 'completed'
              GROUP BY cp.id)
           SELECT id, name, status, reasons FROM (
             SELECT id, name, status, updated_at, array_remove(ARRAY[
                      CASE WHEN last_error IS NOT NULL THEN 'Shopify error: ' || left(last_error, 160) END,
                      CASE WHEN failed_codes > 0 THEN failed_codes || ' code(s) failed to publish' END,
                      CASE WHEN status = 'active' AND codes = 0 THEN 'Active but has no discount codes' END,
                      CASE WHEN status = 'active' AND codes > 0 AND active_codes = 0 THEN 'Active but none of its codes are live' END,
                      CASE WHEN status = 'scheduled' AND codes = 0 AND starts_at < now() + interval '2 days' THEN 'Starts soon but has no discount codes' END,
                      CASE WHEN status = 'paused' AND updated_at < now() - interval '${STALE_DAYS} days' THEN 'Paused for over ${STALE_DAYS} days' END,
                      CASE WHEN status = 'draft' AND created_at < now() - interval '${STALE_DAYS} days' THEN 'Draft not launched for over ${STALE_DAYS} days' END
                    ], NULL) AS reasons
               FROM stats) x
            WHERE cardinality(reasons) > 0
            ORDER BY updated_at DESC LIMIT ${ALERT_LIMIT}`, [shop]),
  ]);
  return {
    endingSoon: endingSoon.rows,
    zeroUsage: zeroUsage.rows, zeroUsageCount: zeroUsageCount.rows[0].n,
    failedCodes: failedCodeCount.rows[0].n, failedCodeList: failedCodes.rows,
    failedJobs: failedJobs.rows,
    attentionCampaigns: attention.rows,
    thresholds: { endingSoonDays: ENDING_SOON_DAYS, zeroUsageDays: ZERO_USAGE_DAYS, staleDays: STALE_DAYS },
  };
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    if (v === null || v === undefined) return "";
    const s = v instanceof Date ? v.toISOString() : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    columns.map((c) => esc(c.label)).join(","),
    ...rows.map((r) => columns.map((c) => esc(typeof c.value === "function" ? c.value(r) : r[c.key])).join(",")),
  ].join("\n");
}
