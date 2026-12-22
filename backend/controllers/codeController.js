import { query } from "../db/pool.js";
import { isValidId } from "../db/repositories/helpers.js";
import { mapCode, ORDER_STATS_SQL, refreshTimeStatuses } from "../db/repositories/campaigns.js";
import { toCsv } from "../db/repositories/reports.js";
import { logAudit } from "../db/repositories/audit.js";
import { actorOf } from "../middleware/roles.js";
import { enqueueJob, retryJob, cancelJob, JOB_LABELS } from "../services/jobService.js";
import { generateCodes, validateCodes, CODE_PATTERN } from "../services/codeGenerator.js";

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });

/** Filters: campaign, influencer, code search, status, created date, expiry date */
function codeFilter(shop, q = {}) {
  const params = [shop];
  const where = ["c.shop = $1"];
  const add = (sql, v) => { params.push(v); where.push(sql.replaceAll("?", `$${params.length}`)); };
  if (q.status) add("c.status = ?", q.status);
  if (q.campaignId && isValidId(q.campaignId)) add("c.campaign_id = ?::uuid", q.campaignId);
  if (q.influencerId && isValidId(q.influencerId)) add("c.influencer_id = ?::uuid", q.influencerId);
  if (q.search) add("(c.coupon_code ILIKE ? OR i.name ILIKE ? OR COALESCE(cp.name, c.campaign_name) ILIKE ?)", `%${q.search}%`);
  if (q.createdFrom) add("c.created_at >= ?", q.createdFrom);
  if (q.createdTo) add("c.created_at <= ?", q.createdTo);
  if (q.expiresFrom) add("cp.ends_at >= ?", q.expiresFrom);
  if (q.expiresTo) add("cp.ends_at <= ?", q.expiresTo);
  if (q.campaignOnly === "true") where.push("c.campaign_id IS NOT NULL");
  return { where: where.join(" AND "), params };
}

const FROM_SQL = `
  FROM influencer_coupons c
  JOIN influencers i ON i.shop = c.shop AND i.id = c.influencer_id
  LEFT JOIN campaigns cp ON cp.id = c.campaign_id`;

const SELECT_SQL = `
  SELECT c.*, i.name AS influencer_name, i.handle AS influencer_handle,
         COALESCE(cp.name, c.campaign_name) AS campaign_label, cp.starts_at, cp.ends_at,
         COALESCE(s.orders, 0) AS orders, COALESCE(s.revenue, 0) AS revenue,
         COALESCE(s.discount, 0) AS discount, COALESCE(s.commission, 0) AS commission
  ${FROM_SQL}
  LEFT JOIN (${ORDER_STATS_SQL}) s ON s.coupon_id = c.id`;

export async function listCodes(req, res) {
  await refreshTimeStatuses(req.shop);
  const { where, params } = codeFilter(req.shop, req.query);
  const pageSize = Math.min(250, Number(req.query.pageSize) || 50);
  const page = Math.max(1, Number(req.query.page) || 1);
  const sort = { code: "c.coupon_code", created: "c.created_at DESC", orders: "orders DESC", revenue: "revenue DESC", expires: "cp.ends_at" }[req.query.sort] || "c.created_at DESC";
  // syncableTotal: filter se mile codes mein kitne abhi sync ho sakte hain (bulk "Select all" ke Sync button ke liye)
  const counts = (await query(
    `SELECT count(*)::int AS n,
            count(*) FILTER (WHERE c.campaign_id IS NOT NULL AND c.status = ANY($${params.length + 1}::text[])
                               AND NOT (c.last_synced_at IS NOT NULL AND c.last_synced_at >= c.updated_at))::int AS syncable
       ${FROM_SQL} WHERE ${where}`, [...params, ELIGIBLE.sync])).rows[0];
  const total = counts.n;
  const { rows } = await query(`${SELECT_SQL} WHERE ${where} ORDER BY ${sort}, c.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
  return res.json({ success: true, items: rows.map(mapCode), total, syncableTotal: counts.syncable, page, pageSize });
}

export async function exportCodes(req, res) {
  const { where, params } = codeFilter(req.shop, req.query);
  const { rows } = await query(`${SELECT_SQL} WHERE ${where} ORDER BY campaign_label, c.coupon_code`, params);
  const csv = toCsv(rows.map(mapCode), [
    { label: "code", key: "code" }, { label: "status", key: "status" }, { label: "campaign", key: "campaignName" },
    { label: "influencer", key: "influencerName" }, { label: "handle", key: "influencerHandle" },
    { label: "commission_type", key: "commissionType" }, { label: "commission_value", key: "commissionValue" },
    { label: "starts_at", key: "startsAt" }, { label: "ends_at", key: "endsAt" }, { label: "created_at", key: "createdAt" },
    { label: "orders", key: "orders" }, { label: "revenue", key: "revenue" }, { label: "discount", key: "discount" },
    { label: "commission", key: "commission" }, { label: "last_error", key: "lastError" },
  ]);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", 'attachment; filename="discount-codes.csv"');
  return res.send(csv);
}

export async function getCode(req, res) {
  if (!isValidId(req.params.id)) return fail(res, 400, "Invalid code ID.");
  const row = (await query(`${SELECT_SQL} WHERE c.shop = $1 AND c.id = $2`, [req.shop, req.params.id])).rows[0];
  if (!row) return fail(res, 404, "Code not found.");
  const orders = (await query("SELECT * FROM influencer_orders WHERE shop = $1 AND coupon_id = $2 ORDER BY order_date DESC LIMIT 200", [req.shop, row.id])).rows;
  return res.json({ success: true, code: mapCode(row), orders });
}

/** Wizard step 4: codes ka preview — { settings, influencerIds, valueHint } */
export async function previewCodes(req, res) {
  const ids = (req.body?.influencerIds || []).filter(isValidId);
  const { rows } = await query("SELECT * FROM influencers WHERE shop = $1 AND id = ANY($2::uuid[]) ORDER BY name", [req.shop, ids]);
  const generated = await generateCodes(req.shop, req.body?.settings || {}, rows, req.body?.valueHint ?? "");
  return res.json({ success: true, codes: await validateCodes(req.shop, generated) });
}

export async function validateCodeList(req, res) {
  return res.json({ success: true, codes: await validateCodes(req.shop, req.body?.codes || []) });
}

/** Draft code ka text badalna (Shopify mein jaane se pehle) */
export async function renameCode(req, res) {
  const coupon = (await query("SELECT * FROM influencer_coupons WHERE shop = $1 AND id = $2", [req.shop, req.params.id])).rows[0];
  if (!coupon) return fail(res, 404, "Code not found.");
  if (coupon.shopify_discount_id) return fail(res, 400, "This code is already in Shopify and can't be renamed.");
  const code = String(req.body?.code || "").trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) return fail(res, 400, "Use 3–60 characters: letters, numbers, - or _");
  const [check] = await validateCodes(req.shop, [{ code }], { ignoreCouponIds: [coupon.id] });
  if (check.error) return fail(res, 400, check.error);
  await query("UPDATE influencer_coupons SET coupon_code = $2, status = CASE WHEN status = 'Failed' THEN 'Draft' ELSE status END, last_error = NULL, updated_at = now() WHERE id = $1", [coupon.id, code]);
  await logAudit({ actor: actorOf(req), action: "code_renamed", entityType: "code", entityId: coupon.id, summary: `Changed code ${coupon.coupon_code} → ${code}`, code });
  return res.json({ success: true });
}

const ELIGIBLE = {
  publish: ["Draft", "Failed"],
  activate: ["Draft", "Failed", "Inactive", "Scheduled"],
  deactivate: ["Active", "Scheduled", "Draft", "Failed"],
  delete: ["Draft", "Failed", "Inactive", "Expired", "Active", "Scheduled"],
  sync: ["Active", "Scheduled", "Inactive", "Expired", "Failed"],
};

// Bulk sync ke baad code mein koi badlav nahi hua
const isSynced = (t) => Boolean(t.last_synced_at && t.updated_at && new Date(t.last_synced_at) >= new Date(t.updated_at));

async function startAction(req, res, action, targets) {
  if (!ELIGIBLE[action]) return fail(res, 400, "Unknown action.");
  if (!targets.length) return fail(res, 400, "No codes selected.");
  const eligible = targets.filter((t) => ELIGIBLE[action].includes(t.status) && t.campaign_id && !(action === "sync" && isSynced(t)));
  const alreadySynced = action === "sync" ? targets.filter((t) => t.campaign_id && isSynced(t)).length : 0;
  const notCampaign = targets.filter((t) => !t.campaign_id).length;
  const ineligible = targets.length - eligible.length;
  if (!eligible.length) {
    return fail(res, 400, alreadySynced === targets.length
      ? "The selected codes are already synced with Shopify. Sync is available again after a code changes."
      : notCampaign
      ? "These codes are not part of a campaign. Manage them from Discounts."
      : `None of the selected codes can be ${action === "delete" ? "deleted" : `${action}d`} in their current status.`, { ineligible });
  }
  const campaignIds = [...new Set(eligible.map((t) => t.campaign_id))];
  const job = await enqueueJob({
    shop: req.shop, type: action, campaignId: campaignIds.length === 1 ? campaignIds[0] : null,
    couponIds: eligible.map((t) => t.id), params: { requested: targets.length, ineligible }, actor: actorOf(req),
  });
  return res.json({ success: true, job, requested: targets.length, queued: eligible.length, ineligible });
}

/** Bulk: { action, couponIds? | campaignId? | filter?, confirm } — admin only */
export async function bulkCodeAction(req, res) {
  const b = req.body || {};
  if (!b.confirm) return fail(res, 400, "Bulk actions must be confirmed.");
  if (b.action === "delete" && b.confirm !== "DELETE") return fail(res, 400, 'Type "DELETE" to confirm bulk deletion.');
  let targets = [];
  if (Array.isArray(b.couponIds) && b.couponIds.length) {
    targets = (await query("SELECT id, status, campaign_id, last_synced_at, updated_at FROM influencer_coupons WHERE shop = $1 AND id = ANY($2::uuid[])", [req.shop, b.couponIds.filter(isValidId)])).rows;
  } else if (b.campaignId || b.filter) {
    const { where, params } = codeFilter(req.shop, { ...(b.filter || {}), campaignId: b.campaignId || b.filter?.campaignId });
    targets = (await query(`SELECT c.id, c.status, c.campaign_id, c.last_synced_at, c.updated_at ${FROM_SQL} WHERE ${where}`, params)).rows;
  }
  return startAction(req, res, b.action, targets);
}

/** Ek code par action (manager+, delete admin+) */
export async function singleCodeAction(req, res) {
  const action = req.body?.action;
  if (action === "delete" && !["admin", "owner"].includes(req.staff?.role)) return fail(res, 403, "Deleting codes needs the admin role.");
  const targets = (await query("SELECT id, status, campaign_id, last_synced_at, updated_at FROM influencer_coupons WHERE shop = $1 AND id = $2", [req.shop, req.params.id])).rows;
  return startAction(req, res, action, targets);
}

// ---------------- jobs ----------------

export async function listJobs(req, res) {
  const params = [req.shop];
  let extra = "";
  if (req.query.campaignId && isValidId(req.query.campaignId)) { params.push(req.query.campaignId); extra = " AND campaign_id = $2"; }
  const { rows } = await query(`SELECT * FROM bulk_jobs WHERE shop = $1${extra} ORDER BY created_at DESC LIMIT 50`, params);
  return res.json({ success: true, jobs: rows.map((j) => ({ ...j, label: JOB_LABELS[j.job_type] })) });
}

export async function getJob(req, res) {
  if (!isValidId(req.params.id)) return fail(res, 400, "Invalid job ID.");
  const job = (await query(
    `SELECT j.*, cp.name AS campaign_name FROM bulk_jobs j LEFT JOIN campaigns cp ON cp.id = j.campaign_id WHERE j.id = $1 AND j.shop = $2`,
    [req.params.id, req.shop]
  )).rows[0];
  if (!job) return fail(res, 404, "Job not found.");
  const { rows: items } = await query(
    `SELECT it.*, i.name AS influencer_name FROM bulk_job_items it
       LEFT JOIN influencer_coupons c ON c.id = it.coupon_id
       LEFT JOIN influencers i ON i.id = c.influencer_id
      WHERE it.job_id = $1
      ORDER BY CASE it.status WHEN 'failed' THEN 0 WHEN 'pending' THEN 1 WHEN 'skipped' THEN 2 ELSE 3 END, it.label LIMIT 5000`,
    [job.id]
  );
  return res.json({ success: true, job: { ...job, label: JOB_LABELS[job.job_type] }, items });
}

export async function retryJobHandler(req, res) {
  const out = await retryJob(req.shop, req.params.id, actorOf(req));
  if (!out) return fail(res, 404, "Job not found.");
  if (out.error) return fail(res, 400, out.error);
  return res.json({ success: true, job: out });
}

export async function cancelJobHandler(req, res) {
  const job = await cancelJob(req.shop, req.params.id);
  if (!job) return fail(res, 400, "This job is not running.");
  return res.json({ success: true, job });
}
