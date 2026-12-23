import { query, withTransaction } from "../db/pool.js";
import { isValidId, mapInfluencer } from "../db/repositories/helpers.js";
import { ORDER_STATS_SQL, getCampaign, refreshTimeStatuses } from "../db/repositories/campaigns.js";
import { summary, toCsv, influencerPerformance } from "../db/repositories/reports.js";
import { logAudit } from "../db/repositories/audit.js";
import { actorOf } from "../middleware/roles.js";
import { influencerSchema } from "../validations/influencerSchema.js";
import { generateCodes, takenCodes, validateCodes } from "../services/codeGenerator.js";
import { enqueueJob } from "../services/jobService.js";
import { legacyDiscountType } from "../services/campaignDiscountService.js";

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });

/**
 * Influencer profile: saare campaigns + codes + orders + revenue + discount + commission ek jagah.
 */
export async function getInfluencerProfile(req, res) {
  if (!isValidId(req.params.id)) return fail(res, 400, "Invalid influencer ID.");
  const row = (await query("SELECT * FROM influencers WHERE shop = $1 AND id = $2", [req.shop, req.params.id])).rows[0];
  if (!row) return fail(res, 404, "Influencer not found.");
  await refreshTimeStatuses(req.shop); // end time nikal gaya ho to codes "Expired" dikhein
  const [stats, codes, orders] = await Promise.all([
    summary(req.shop, { influencerId: row.id }),
    query(
      `SELECT c.id, c.coupon_code AS code, c.status, c.commission_type, c.commission_value, c.created_at,
              c.campaign_id, COALESCE(cp.name, c.campaign_name) AS campaign_name, cp.status AS campaign_status,
              cp.starts_at, cp.ends_at,
              COALESCE(s.orders, 0) AS orders, COALESCE(s.revenue, 0) AS revenue,
              COALESCE(s.discount, 0) AS discount, COALESCE(s.commission, 0) AS commission
         FROM influencer_coupons c
         LEFT JOIN campaigns cp ON cp.id = c.campaign_id
         LEFT JOIN (${ORDER_STATS_SQL}) s ON s.coupon_id = c.id
        WHERE c.shop = $1 AND c.influencer_id = $2
        ORDER BY c.created_at DESC`,
      [req.shop, row.id]
    ).then((r) => r.rows),
    query(
      `SELECT o.*, cp.name AS campaign_name FROM influencer_orders o LEFT JOIN campaigns cp ON cp.id = o.campaign_id
        WHERE o.shop = $1 AND o.influencer_id = $2 ORDER BY o.order_date DESC LIMIT 100`,
      [req.shop, row.id]
    ).then((r) => r.rows),
  ]);
  const portalUrl = row.portal_token && row.portal_enabled && process.env.FRONTEND_URL
    ? `${process.env.FRONTEND_URL.split(",")[0].trim().replace(/\/+$/, "")}/portal/${row.portal_token}`
    : null;
  return res.json({
    success: true,
    influencer: { ...mapInfluencer(row), portalUrl },
    stats, codes, orders,
  });
}

export async function exportInfluencers(req, res) {
  const rows = await influencerPerformance(req.shop, {});
  const contacts = new Map((await query("SELECT id, contact_number, profile_url, notes FROM influencers WHERE shop = $1", [req.shop])).rows.map((r) => [r.id, r]));
  const csv = toCsv(rows, [
    { label: "name", key: "name" }, { label: "email", key: "email" },
    { label: "contactNumber", value: (r) => contacts.get(r.id)?.contact_number },
    { label: "platform", key: "platform" }, { label: "handle", key: "handle" },
    { label: "profileUrl", value: (r) => contacts.get(r.id)?.profile_url }, { label: "status", key: "status" },
    { label: "notes", value: (r) => contacts.get(r.id)?.notes },
    { label: "campaigns", key: "campaigns" }, { label: "codes", key: "codes" }, { label: "orders", key: "orders" },
    { label: "revenue", value: (r) => Number(r.revenue).toFixed(2) }, { label: "discount", value: (r) => Number(r.discount).toFixed(2) },
    { label: "commission", value: (r) => Number(r.commission).toFixed(2) },
  ]);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", 'attachment; filename="influencers.csv"');
  return res.send(csv);
}

/**
 * Bulk import (CSV / Excel frontend par parse hota hai, rows yahan aati hain).
 * body: { rows: [{ name, email, contactNumber, platform, handle, profileUrl, status, notes,
 *                  code?, commissionType?, commissionValue? }], mode: 'skip'|'update', campaignId?, dryRun? }
 * Har row ka result (create / update / skip / error + reason) wapas aata hai.
 */
export async function importInfluencers(req, res) {
  const { rows: input = [], mode = "skip", campaignId = null, dryRun = false } = req.body || {};
  if (!Array.isArray(input) || !input.length) return fail(res, 400, "No rows to import.");
  if (input.length > 5000) return fail(res, 400, "Maximum 5,000 rows per import.");
  const campaign = campaignId ? await getCampaign(campaignId) : null;
  if (campaignId && !campaign) return fail(res, 404, "Campaign not found.");
  if (campaign?.status === "completed") return fail(res, 400, "Campaign is completed. Extend it before adding influencers.");

  const existing = new Map((await query("SELECT id, email FROM influencers WHERE shop = $1", [req.shop])).rows.map((r) => [r.email.toLowerCase(), r.id]));
  const inCampaign = campaign
    ? new Set((await query("SELECT influencer_id FROM influencer_coupons WHERE campaign_id = $1", [campaign.id])).rows.map((r) => String(r.influencer_id)))
    : new Set();
  const seen = new Set();

  const results = input.map((raw, idx) => {
    const parsed = influencerSchema.safeParse({
      name: raw.name, email: raw.email, contactNumber: String(raw.contactNumber ?? raw.contact_number ?? raw.phone ?? ""),
      status: raw.status ? String(raw.status).charAt(0).toUpperCase() + String(raw.status).slice(1).toLowerCase() : undefined,
      platform: raw.platform ?? "", handle: raw.handle ?? "", profileUrl: raw.profileUrl ?? raw.profile_url ?? "", notes: raw.notes ?? "",
    });
    const errors = parsed.success ? [] : parsed.error.issues.map((i) => `${i.path[0]}: ${i.message}`);
    const email = parsed.success ? parsed.data.email : String(raw.email || "").toLowerCase();
    if (email && seen.has(email)) errors.push("Duplicate email in this file.");
    if (email) seen.add(email);
    const commissionType = raw.commissionType || raw.commission_type || "none";
    if (!["none", "percentage", "fixed_per_order"].includes(commissionType)) errors.push("commissionType must be none, percentage or fixed_per_order.");
    const existingId = existing.get(email) || null;
    let action = existingId ? (mode === "update" ? "update" : "skip") : "create";
    if (errors.length) action = "error";
    return {
      row: Number(raw.__row) || idx + 2, action, errors, existingId, data: parsed.success ? parsed.data : { name: raw.name, email },
      code: raw.code ? String(raw.code).trim().toUpperCase() : null, commissionType, commissionValue: Number(raw.commissionValue ?? raw.commission_value) || 0,
    };
  });

  if (campaign) {
    const withCodes = results.filter((r) => r.action !== "error" && r.code);
    for (const c of await validateCodes(req.shop, withCodes.map((r) => ({ row: r.row, code: r.code })))) {
      if (!c.error) continue;
      const target = results.find((r) => r.row === c.row);
      target.errors.push(`code: ${c.error}`);
      target.action = "error";
    }
  }

  const counts = { create: 0, update: 0, skip: 0, error: 0 };
  results.forEach((r) => { counts[r.action] += 1; });
  if (dryRun) return res.json({ success: true, dryRun: true, counts, rows: results });

  const outcome = await withTransaction(async (client) => {
    for (const r of results) {
      if (r.action === "create") {
        const d = r.data;
        r.influencerId = (await client.query(
          `INSERT INTO influencers (shop, name, email, contact_number, status, platform, handle, profile_url, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [req.shop, d.name, d.email, d.contactNumber, d.status || "Active", d.platform, d.handle, d.profileUrl, d.notes]
        )).rows[0].id;
      } else if (r.action === "update") {
        const d = r.data;
        await client.query(
          `UPDATE influencers SET name = $3, contact_number = $4, status = COALESCE($5, status),
                  platform = COALESCE(NULLIF($6, ''), platform), handle = COALESCE(NULLIF($7, ''), handle),
                  profile_url = COALESCE(NULLIF($8, ''), profile_url), notes = COALESCE(NULLIF($9, ''), notes), updated_at = now()
            WHERE shop = $1 AND id = $2`,
          [req.shop, r.existingId, d.name, d.contactNumber, d.status || null, d.platform, d.handle, d.profileUrl, d.notes]
        );
        r.influencerId = r.existingId;
      } else if (r.action === "skip") {
        r.influencerId = r.existingId;
      }
    }
    if (!campaign) return { assigned: 0, couponIds: [] };

    const toAssign = results.filter((r) => r.influencerId && !inCampaign.has(String(r.influencerId)));
    const taken = await takenCodes(req.shop);
    toAssign.filter((r) => r.code).forEach((r) => taken.add(r.code));
    const needGen = toAssign.filter((r) => !r.code).map((r) => ({ id: r.influencerId, name: r.data.name, handle: r.data.handle }));
    const generated = await generateCodes(req.shop, campaign.codeSettings, needGen,
      campaign.discountKind === "basic" ? campaign.discountConfig?.discountValue ?? "" : "", taken);
    const couponIds = [];
    for (const r of toAssign) {
      const code = r.code || generated.find((g) => String(g.influencerId) === String(r.influencerId))?.code;
      const row = (await client.query(
        `INSERT INTO influencer_coupons (shop, influencer_id, coupon_code, campaign_name, discount_type, discount_value,
                                         campaign_config, status, campaign_id, commission_type, commission_value)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'Draft', $8, $9, $10) RETURNING id`,
        [req.shop, r.influencerId, code, campaign.name, legacyDiscountType(campaign.discountKind, campaign.discountConfig),
          campaign.discountKind === "basic" ? Number(campaign.discountConfig?.discountValue) || 0 : 0,
          JSON.stringify(campaign.discountConfig || {}), campaign.id, r.commissionType, r.commissionValue]
      )).rows[0];
      r.assignedCode = code;
      couponIds.push(row.id);
    }
    return { assigned: toAssign.length, couponIds };
  });

  let job = null;
  if (campaign && ["active", "scheduled", "paused"].includes(campaign.status) && outcome.couponIds.length) {
    job = await enqueueJob({ shop: req.shop, type: "publish", campaignId: campaign.id, couponIds: outcome.couponIds, actor: actorOf(req) });
  }
  await logAudit({
    actor: actorOf(req), action: "influencers_imported", entityType: "influencer",
    summary: `Import: ${counts.create} created, ${counts.update} updated, ${counts.skip} skipped, ${counts.error} with errors${campaign ? `; ${outcome.assigned} added to "${campaign.name}"` : ""}`,
    outcome: counts.error ? (counts.create + counts.update ? "partial" : "failed") : "success",
    affectedCount: counts.create + counts.update,
    details: { errors: results.filter((r) => r.errors.length).map((r) => ({ row: r.row, errors: r.errors })) },
  });
  return res.json({ success: true, counts, assigned: outcome.assigned, job, rows: results });
}
