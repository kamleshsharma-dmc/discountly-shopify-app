import { query } from "../db/pool.js";
import { shopifyGraphQL } from "../lib/shopifyClient.js";

/**
 * Order attribution (confirmed scope: "order punched through their discount code"):
 *  - Order us influencer ko jaata hai jiska code order par laga (campaign code ya purana assignment).
 *  - net_sales  = current subtotal (discount + refund ke baad, tax/shipping ke bina) — SHOP currency mein
 *  - order_value = total price (purani screens ke liye, jaisa pehle tha)
 *  - discount_amount = us code se mila discount (shop currency)
 *  - Cancelled orders save rehte hain lekin reports mein count nahi hote.
 *  - Ek order par kai Discountly codes hon to net sales unmein barabar baante jaate hain.
 */

const num = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const round = (n) => Math.round(n * 100) / 100;

async function findMatches(shop, codes) {
  if (!codes.length) return [];
  const coupons = (await query(
    `SELECT id AS coupon_id, influencer_id, campaign_id, coupon_code AS code
       FROM influencer_coupons WHERE shop = $1 AND coupon_code = ANY($2::text[])`,
    [shop, codes]
  )).rows;
  const known = new Set(coupons.map((c) => `${c.influencer_id}:${c.code}`));
  // Purane manual assignments (Influencer -> Shopify discount) bhi gine jaate hain
  const legacy = (await query(
    `SELECT NULL::uuid AS coupon_id, influencer_id, NULL::uuid AS campaign_id, discount_code AS code
       FROM influencer_discount_assignments WHERE shop = $1 AND discount_code = ANY($2::text[])`,
    [shop, codes]
  )).rows.filter((a) => !known.has(`${a.influencer_id}:${a.code}`));
  return [...coupons, ...legacy];
}

async function upsertRow(shop, row) {
  await query(
    `INSERT INTO influencer_orders
       (shop, influencer_id, shopify_order_id, coupon_code, order_number, order_date, order_value, currency,
        order_status, financial_status, fulfillment_status, campaign_id, coupon_id, net_sales, discount_amount,
        shop_currency, cancelled_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     ON CONFLICT (shop, influencer_id, shopify_order_id, coupon_code) DO UPDATE SET
       order_number = EXCLUDED.order_number, order_value = EXCLUDED.order_value, currency = EXCLUDED.currency,
       order_status = EXCLUDED.order_status, financial_status = EXCLUDED.financial_status,
       fulfillment_status = EXCLUDED.fulfillment_status, campaign_id = COALESCE(EXCLUDED.campaign_id, influencer_orders.campaign_id),
       coupon_id = COALESCE(EXCLUDED.coupon_id, influencer_orders.coupon_id), net_sales = EXCLUDED.net_sales,
       discount_amount = EXCLUDED.discount_amount, shop_currency = EXCLUDED.shop_currency,
       cancelled_at = EXCLUDED.cancelled_at, updated_at = now()`,
    [shop, row.influencerId, row.orderId, row.code, row.orderNumber, row.orderDate, row.orderValue, row.currency,
      row.orderStatus, row.financialStatus, row.fulfillmentStatus, row.campaignId, row.couponId, row.netSales,
      row.discount, row.shopCurrency, row.cancelledAt]
  );
}

/** orders/create, orders/updated, orders/cancelled webhook (REST payload) */
export async function attributeOrderFromWebhook(shop, order) {
  const codeEntries = (order.discount_codes || [])
    .map((d) => ({ code: String(d?.code || "").trim().toUpperCase(), amount: num(d?.amount), type: d?.type }))
    .filter((d) => d.code);
  if (!codeEntries.length || !order.id) return 0;
  const matches = await findMatches(shop, [...new Set(codeEntries.map((d) => d.code))]);
  if (!matches.length) return 0;

  const shopMoney = (set, fallback) => num(set?.shop_money?.amount ?? fallback);
  const shopCurrency = order.current_total_price_set?.shop_money?.currency_code
    || order.total_price_set?.shop_money?.currency_code || order.currency;
  const shopTotal = shopMoney(order.total_price_set, order.total_price);
  const presTotal = num(order.total_price_set?.presentment_money?.amount ?? order.total_price);
  const ratio = presTotal > 0 && shopTotal > 0 ? shopTotal / presTotal : 1;
  const netSales = shopMoney(order.current_subtotal_price_set, order.current_subtotal_price ?? order.subtotal_price);
  const distinctCodes = new Set(matches.map((m) => m.code)).size || 1;
  const financialStatus = String(order.financial_status || "PENDING").toUpperCase();

  for (const m of matches) {
    const entry = codeEntries.find((d) => d.code === m.code);
    await upsertRow(shop, {
      influencerId: m.influencer_id,
      orderId: String(order.id),
      code: m.code,
      orderNumber: String(order.name || order.order_number || ""),
      orderDate: order.created_at ? new Date(order.created_at) : new Date(),
      orderValue: num(order.total_price),
      currency: String(order.currency || shopCurrency || "INR").toUpperCase(),
      orderStatus: order.cancelled_at ? "Cancelled" : financialStatus,
      financialStatus,
      fulfillmentStatus: String(order.fulfillment_status || "UNFULFILLED").toUpperCase(),
      campaignId: m.campaign_id,
      couponId: m.coupon_id,
      netSales: round(netSales / distinctCodes),
      discount: round((entry?.amount || 0) * (entry?.type === "shipping" ? 1 : ratio)),
      shopCurrency,
      cancelledAt: order.cancelled_at || null,
    });
  }
  return matches.length;
}

const ORDERS_QUERY = `
query($cursor: String, $q: String!) {
  orders(first: 100, after: $cursor, query: $q, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      legacyResourceId name createdAt cancelledAt displayFinancialStatus displayFulfillmentStatus discountCodes
      currencyCode
      totalPriceSet { presentmentMoney { amount } }
      currentSubtotalPriceSet { shopMoney { amount currencyCode } }
      currentTotalDiscountsSet { shopMoney { amount } }
    }
  }
}`;

/** Backfill: pichhle orders (default 60 din) jo Discountly codes se aaye */
// dateField "updated_at" se naye orders ke saath refund / cancel hue orders bhi aate hain
export async function importPastOrders(shop, { since, dateField = "created_at" } = {}) {
  const from = since ? new Date(since) : new Date(Date.now() - 60 * 86400000);
  const field = dateField === "updated_at" ? "updated_at" : "created_at";
  let cursor = null;
  let scanned = 0;
  let matched = 0;
  for (let page = 0; page < 500; page += 1) {
    const data = await shopifyGraphQL(ORDERS_QUERY, { cursor, q: `${field}:>='${from.toISOString()}'` }, { shop });
    for (const o of data.orders.nodes) {
      scanned += 1;
      const codes = (o.discountCodes || []).map((c) => String(c).toUpperCase());
      if (!codes.length) continue;
      const matches = await findMatches(shop, codes);
      if (!matches.length) continue;
      const distinct = new Set(matches.map((m) => m.code)).size || 1;
      const financialStatus = String(o.displayFinancialStatus || "PENDING").toUpperCase();
      for (const m of matches) {
        await upsertRow(shop, {
          influencerId: m.influencer_id,
          orderId: String(o.legacyResourceId),
          code: m.code,
          orderNumber: o.name,
          orderDate: new Date(o.createdAt),
          orderValue: num(o.totalPriceSet?.presentmentMoney?.amount),
          currency: o.currencyCode,
          orderStatus: o.cancelledAt ? "Cancelled" : financialStatus,
          financialStatus,
          fulfillmentStatus: String(o.displayFulfillmentStatus || "UNFULFILLED").toUpperCase(),
          campaignId: m.campaign_id,
          couponId: m.coupon_id,
          netSales: round(num(o.currentSubtotalPriceSet?.shopMoney?.amount) / distinct),
          // Admin API order-level discount deta hai; codes mein barabar baanta
          discount: round(num(o.currentTotalDiscountsSet?.shopMoney?.amount) / codes.length),
          shopCurrency: o.currentSubtotalPriceSet?.shopMoney?.currencyCode,
          cancelledAt: o.cancelledAt,
        });
        matched += 1;
      }
    }
    if (!data.orders.pageInfo.hasNextPage) break;
    cursor = data.orders.pageInfo.endCursor;
  }
  return { scanned, matched };
}
