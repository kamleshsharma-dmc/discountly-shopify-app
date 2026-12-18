import { query } from "../pool.js";
import { currentShop, isValidId } from "./helpers.js";

function mapOrder(row) {
  return {
    _id: row.id,
    influencerId: row.influencer_id,
    shopifyOrderId: row.shopify_order_id,
    orderNumber: row.order_number,
    orderDate: row.order_date,
    orderValue: row.order_value,
    currency: row.currency,
    couponCode: row.coupon_code,
    orderStatus: row.order_status,
    financialStatus: row.financial_status,
    fulfillmentStatus: row.fulfillment_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findOrdersByInfluencer(influencerId) {
  if (!isValidId(influencerId)) return [];
  const { rows } = await query(
    `SELECT * FROM influencer_orders
      WHERE shop = $1 AND influencer_id = $2
      ORDER BY order_date DESC`,
    [currentShop(), influencerId]
  );
  return rows.map(mapOrder);
}

// Webhook: same order + influencer + coupon dobara aaye to update, warna insert
export async function upsertInfluencerOrder(order) {
  const { rows } = await query(
    `INSERT INTO influencer_orders
       (shop, influencer_id, shopify_order_id, coupon_code, order_number,
        order_date, order_value, currency, order_status, financial_status,
        fulfillment_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (shop, influencer_id, shopify_order_id, coupon_code) DO UPDATE
       SET order_number = EXCLUDED.order_number,
           order_date = EXCLUDED.order_date,
           order_value = EXCLUDED.order_value,
           currency = EXCLUDED.currency,
           order_status = EXCLUDED.order_status,
           financial_status = EXCLUDED.financial_status,
           fulfillment_status = EXCLUDED.fulfillment_status,
           updated_at = now()
     RETURNING id, (xmax = 0) AS inserted`,
    [
      currentShop(),
      order.influencerId,
      order.shopifyOrderId,
      String(order.couponCode).trim().toUpperCase(),
      order.orderNumber || "",
      order.orderDate,
      order.orderValue,
      order.currency,
      order.orderStatus,
      order.financialStatus,
      order.fulfillmentStatus,
    ]
  );
  return { id: rows[0].id, inserted: rows[0].inserted };
}

export async function deleteOrdersByShopifyIds(shopifyOrderIds) {
  if (shopifyOrderIds.length === 0) return 0;
  const { rowCount } = await query(
    `DELETE FROM influencer_orders
      WHERE shop = $1 AND shopify_order_id = ANY($2::text[])`,
    [currentShop(), shopifyOrderIds]
  );
  return rowCount;
}

// ---------- Reports ----------
// Ek Shopify order kai coupon rows mein ho sakta hai — order ek hi baar gina jaata hai.

export async function getOverallOrderSummary() {
  const { rows } = await query(
    `WITH per_order AS (
       SELECT shopify_order_id,
              (array_agg(order_value ORDER BY created_at))[1] AS order_value,
              bool_or(upper(financial_status) = 'PAID') AS paid
         FROM influencer_orders
        WHERE shop = $1
        GROUP BY shopify_order_id
     )
     SELECT count(*)::int AS total_orders,
            coalesce(sum(order_value), 0) AS overall_sales,
            (count(*) FILTER (WHERE paid))::int AS paid_orders
       FROM per_order`,
    [currentShop()]
  );
  return {
    totalOrders: rows[0].total_orders,
    overallSales: rows[0].overall_sales,
    paidOrders: rows[0].paid_orders,
  };
}

export async function getSalesByInfluencer() {
  const { rows } = await query(
    `WITH per_order AS (
       SELECT influencer_id, shopify_order_id,
              (array_agg(order_value ORDER BY created_at))[1] AS order_value,
              bool_or(upper(financial_status) = 'PAID') AS paid
         FROM influencer_orders
        WHERE shop = $1
        GROUP BY influencer_id, shopify_order_id
     )
     SELECT influencer_id,
            count(*)::int AS total_orders,
            coalesce(sum(order_value), 0) AS total_sales,
            (count(*) FILTER (WHERE paid))::int AS paid_orders
       FROM per_order
      GROUP BY influencer_id`,
    [currentShop()]
  );
  return rows.map((row) => ({
    influencerId: row.influencer_id,
    totalOrders: row.total_orders,
    totalSales: row.total_sales,
    paidOrders: row.paid_orders,
  }));
}

export async function getGroupedOrdersForInfluencer(influencerId) {
  const { rows } = await query(
    `SELECT shopify_order_id,
            (array_agg(order_number ORDER BY created_at))[1] AS order_number,
            (array_agg(order_date ORDER BY created_at))[1] AS order_date,
            (array_agg(order_value ORDER BY created_at))[1] AS order_value,
            (array_agg(currency ORDER BY created_at))[1] AS currency,
            array_agg(DISTINCT coupon_code) AS coupon_codes,
            array_agg(DISTINCT order_status) AS order_statuses,
            array_agg(DISTINCT financial_status) AS financial_statuses,
            (array_agg(fulfillment_status ORDER BY created_at))[1] AS fulfillment_status
       FROM influencer_orders
      WHERE shop = $1 AND influencer_id = $2
      GROUP BY shopify_order_id
      ORDER BY order_date DESC`,
    [currentShop(), influencerId]
  );
  return rows.map((row) => ({
    _id: row.shopify_order_id,
    orderNumber: row.order_number,
    orderDate: row.order_date,
    orderValue: row.order_value,
    currency: row.currency,
    couponCodes: row.coupon_codes,
    orderStatuses: row.order_statuses,
    financialStatuses: row.financial_statuses,
    fulfillmentStatus: row.fulfillment_status,
  }));
}
