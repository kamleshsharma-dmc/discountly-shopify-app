// Ek baar chalane wali script: purana MongoDB data PostgreSQL mein copy karti hai.
//
// Usage (apne laptop se, Render ka EXTERNAL Database URL use karke):
//   npm install --no-save mongodb
//   MONGO_URI="mongodb+srv://..." DATABASE_URL="postgresql://...render.com/..." \
//     node scripts/importFromMongo.js your-store.myshopify.com
//
// - Purane ObjectId ki jagah naye UUID bante hain (links sahi rehte hain).
// - Script dobara chalane par duplicate nahi banate (ON CONFLICT DO NOTHING / upsert).
import "dotenv/config";
import crypto from "node:crypto";
import { pool, withTransaction } from "../db/pool.js";
import { runMigrations } from "../db/migrate.js";
import { isValidShop } from "../lib/shopifyConfig.js";

const str = (v) => (v === undefined || v === null ? "" : String(v));
const dateOr = (v, fallback = new Date()) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : fallback;
};

/**
 * Mongo documents (arrays) ko Postgres mein daalta hai.
 * Alag function taaki bina MongoDB ke bhi test ho sake.
 */
export async function importData(shop, data, client) {
  const idMap = new Map(); // mongo influencer _id -> postgres uuid
  const stats = { influencers: 0, coupons: 0, assignments: 0, orders: 0, logs: 0, skipped: 0 };

  await client.query(
    "INSERT INTO shops (shop) VALUES ($1) ON CONFLICT (shop) DO NOTHING",
    [shop]
  );

  for (const doc of data.influencers) {
    const email = str(doc.email).trim().toLowerCase();
    const { rows } = await client.query(
      `INSERT INTO influencers (id, shop, name, email, contact_number, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (shop, email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [
        crypto.randomUUID(),
        shop,
        str(doc.name).trim() || "Unknown",
        email,
        str(doc.contactNumber).trim(),
        doc.status === "Inactive" ? "Inactive" : "Active",
        dateOr(doc.createdAt),
        dateOr(doc.updatedAt),
      ]
    );
    idMap.set(str(doc._id), rows[0].id);
    stats.influencers++;
  }

  const influencerUuid = (mongoId) => idMap.get(str(mongoId?._id ?? mongoId));

  for (const doc of data.coupons) {
    const influencerId = influencerUuid(doc.influencerId);
    if (!influencerId) { stats.skipped++; continue; }
    const { rowCount } = await client.query(
      `INSERT INTO influencer_coupons
         (shop, influencer_id, coupon_code, campaign_name, discount_type, discount_value,
          shopify_discount_id, campaign_config, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (shop, coupon_code) DO NOTHING`,
      [
        shop,
        influencerId,
        str(doc.couponCode).trim().toUpperCase(),
        str(doc.campaignName).trim(),
        str(doc.discountType) || "amount_off_products",
        Number(doc.discountValue) || 0,
        doc.shopifyDiscountId || null,
        doc.campaignConfig ? JSON.stringify(doc.campaignConfig) : null,
        doc.status === "Inactive" ? "Inactive" : "Active",
        dateOr(doc.createdAt),
        dateOr(doc.updatedAt),
      ]
    );
    stats.coupons += rowCount;
  }

  for (const doc of data.assignments) {
    const influencerId = influencerUuid(doc.influencerId);
    if (!influencerId || !doc.shopifyDiscountId) { stats.skipped++; continue; }
    await client.query(
      `INSERT INTO influencer_discount_assignments
         (shop, influencer_id, shopify_discount_id, discount_code, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (shop, shopify_discount_id) DO UPDATE
         SET influencer_id = EXCLUDED.influencer_id, discount_code = EXCLUDED.discount_code`,
      [
        shop,
        influencerId,
        str(doc.shopifyDiscountId),
        str(doc.discountCode).trim().toUpperCase(),
        dateOr(doc.createdAt),
        dateOr(doc.updatedAt),
      ]
    );
    stats.assignments++;
  }

  for (const doc of data.orders) {
    const influencerId = influencerUuid(doc.influencerId);
    if (!influencerId) { stats.skipped++; continue; }
    const { rowCount } = await client.query(
      `INSERT INTO influencer_orders
         (shop, influencer_id, shopify_order_id, order_number, order_date, order_value,
          currency, coupon_code, order_status, financial_status, fulfillment_status,
          created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (shop, influencer_id, shopify_order_id, coupon_code) DO NOTHING`,
      [
        shop,
        influencerId,
        str(doc.shopifyOrderId),
        str(doc.orderNumber),
        dateOr(doc.orderDate),
        Number(doc.orderValue) || 0,
        str(doc.currency) || "INR",
        str(doc.couponCode).trim().toUpperCase(),
        str(doc.orderStatus) || "Pending",
        str(doc.financialStatus) || "PENDING",
        str(doc.fulfillmentStatus) || "UNFULFILLED",
        dateOr(doc.createdAt),
        dateOr(doc.updatedAt),
      ]
    );
    stats.orders += rowCount;
  }

  for (const doc of data.logs) {
    await client.query(
      `INSERT INTO activity_logs (shop, time, discount_id, name, code, success, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        shop,
        dateOr(doc.time),
        str(doc.id),
        str(doc.name) || "Unknown Discount",
        str(doc.code) || "—",
        Boolean(doc.success),
        str(doc.message),
      ]
    );
    stats.logs++;
  }

  return stats;
}

async function main() {
  const shop = process.argv[2];
  if (!isValidShop(shop)) {
    console.error("Usage: node scripts/importFromMongo.js your-store.myshopify.com");
    process.exit(1);
  }
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is required.");
    process.exit(1);
  }

  let MongoClient;
  try {
    ({ MongoClient } = await import("mongodb"));
  } catch {
    console.error("Run `npm install --no-save mongodb` first.");
    process.exit(1);
  }

  const mongo = new MongoClient(process.env.MONGO_URI);
  await mongo.connect();
  const db = mongo.db();

  // Purane single-store docs mein `shop` nahi hota; multi-store docs mein ho sakta hai
  const filter = { $or: [{ shop: { $exists: false } }, { shop }] };
  const read = (name) => db.collection(name).find(filter).toArray();

  const data = {
    influencers: await read("influencers"),
    coupons: await read("influencercoupons"),
    assignments: await read("influencerdiscountassignments"),
    orders: await read("influencerorders"),
    logs: await read("activitylogs"),
  };
  console.log("Read from MongoDB:", Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, v.length])
  ));

  await runMigrations();
  const stats = await withTransaction((client) => importData(shop, data, client));
  console.log("Imported into PostgreSQL:", stats);

  await mongo.close();
  await pool.end();
}

import { fileURLToPath } from "node:url";
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(async (error) => {
    console.error("Import failed:", error.message);
    await pool.end().catch(() => {});
    process.exit(1);
  });
}
