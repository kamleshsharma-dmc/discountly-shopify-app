import { query, withTransaction } from "../db/pool.js";
import { isValidId } from "../db/repositories/helpers.js";
import {
  getCampaign, insertCampaign, updateCampaignRow, listCampaignCodes, refreshTimeStatuses,
} from "../db/repositories/campaigns.js";
import { campaignPerformance, summary } from "../db/repositories/reports.js";
import { logAudit } from "../db/repositories/audit.js";
import { actorOf } from "../middleware/roles.js";
import { enqueueJob } from "../services/jobService.js";
import { generateCodes, takenCodes, validateCodes } from "../services/codeGenerator.js";
import {
  DISCOUNT_KINDS, validateDiscountConfig, buildDiscountInput, updateCampaignDiscount, listRedeemCodes, fetchUsageLimit,
  setCampaignWindow, deactivateCampaignDiscount, deleteCampaignDiscount, changeDiscountTags, legacyDiscountType,
} from "../services/campaignDiscountService.js";

const COMMISSION_TYPES = ["none", "percentage", "fixed_per_order"];
const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });

function validateDetails(b) {
  const errors = [];
  if (!String(b.name || "").trim() || String(b.name).trim().length > 100) errors.push("Campaign name is required (max 100 characters).");
  if (!b.startsAt || Number.isNaN(Date.parse(b.startsAt))) errors.push("Enter a valid start date.");
  if (b.endsAt && Number.isNaN(Date.parse(b.endsAt))) errors.push("Enter a valid end date.");
  if (b.startsAt && b.endsAt && new Date(b.endsAt) <= new Date(b.startsAt)) errors.push("End date must be after the start date.");
  return errors;
}

function cleanCodeSettings(s = {}) {
  return {
    style: ["legacy", "random", "handle"].includes(s.style) ? s.style : "legacy",
    prefix: String(s.prefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20),
    length: Math.min(16, Math.max(4, Number(s.length) || 6)),
    suffix: String(s.suffix || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10),
  };
}

const valueHint = (kind, cfg) => (kind === "basic" ? cfg?.discountValue ?? "" : "");

function normAssignments(list = []) {
  return (Array.isArray(list) ? list : []).map((a) => ({
    influencerId: String(a.influencerId || "").trim().toLowerCase(),
    code: a.code ? String(a.code).trim().toUpperCase() : null,
    commissionType: COMMISSION_TYPES.includes(a.commissionType) ? a.commissionType : "none",
    commissionValue: Math.max(0, Number(a.commissionValue) || 0),
  }));
}

/** Campaign mein influencers + unke codes (Draft) jodta hai. Transaction client ke saath. */
async function addAssignments(client, shop, campaign, assignments) {
  if (assignments.some((a) => !isValidId(a.influencerId))) throw Object.assign(new Error("One or more influencer IDs are invalid."), { status: 400 });
  if (new Set(assignments.map((a) => a.influencerId)).size !== assignments.length) {
    throw Object.assign(new Error("An influencer can only have one code per campaign."), { status: 400 });
  }
  const ids = assignments.map((a) => a.influencerId);
  const infs = (await client.query("SELECT * FROM influencers WHERE shop = $1 AND id = ANY($2::uuid[])", [shop, ids])).rows;
  if (infs.length !== ids.length) throw Object.assign(new Error("One or more influencers were not found."), { status: 404 });
  const already = new Set((await client.query("SELECT influencer_id FROM influencer_coupons WHERE campaign_id = $1", [campaign.id])).rows.map((r) => String(r.influencer_id)));
  const fresh = assignments.filter((a) => !already.has(a.influencerId));

  const taken = await takenCodes(shop);
  fresh.filter((a) => a.code).forEach((a) => taken.add(a.code));
  const needGen = infs.filter((i) => fresh.some((a) => a.influencerId === String(i.id) && !a.code));
  const generated = await generateCodes(shop, campaign.codeSettings, needGen, valueHint(campaign.discountKind, campaign.discountConfig), taken);
  const final = fresh.map((a) => ({ ...a, code: a.code || generated.find((g) => String(g.influencerId) === a.influencerId)?.code }));
  const checked = await validateCodes(shop, final);
  const bad = checked.filter((c) => c.error);
  if (bad.length) throw Object.assign(new Error(`Some codes are invalid: ${bad.map((b) => `${b.code} (${b.error})`).join(", ")}`), { status: 400, details: bad });

  const value = campaign.discountKind === "basic" ? Number(campaign.discountConfig?.discountValue) || 0 : 0;
  const couponIds = [];
  for (const a of checked) {
    const row = (await client.query(
      `INSERT INTO influencer_coupons (shop, influencer_id, coupon_code, campaign_name, discount_type, discount_value,
                                       campaign_config, status, campaign_id, commission_type, commission_value)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Draft', $8, $9, $10) RETURNING id`,
      [shop, a.influencerId, a.code, campaign.name, legacyDiscountType(campaign.discountKind, campaign.discountConfig), value,
        JSON.stringify(campaign.discountConfig || {}), campaign.id, a.commissionType, a.commissionValue]
    )).rows[0];
    couponIds.push(row.id);
  }
  return { added: checked.length, skipped: assignments.length - fresh.length, couponIds };
}

async function launch(shop, campaign, mode, actor) {
  const now = new Date();
  let startsAt = new Date(campaign.startsAt);
  if (mode === "schedule" && startsAt <= now) throw Object.assign(new Error("To schedule, the start date must be in the future. Use Activate to start now."), { status: 400 });
  if (mode !== "schedule" && startsAt > now) startsAt = now;
  if (campaign.endsAt && new Date(campaign.endsAt) <= startsAt) throw Object.assign(new Error("End date must be after the start date."), { status: 400 });

  await updateCampaignRow(campaign.id, { status: mode === "schedule" ? "scheduled" : "active", startsAt: startsAt.toISOString() }, shop);
  await query("UPDATE influencer_coupons SET status = 'Draft' WHERE campaign_id = $1 AND status = 'Failed'", [campaign.id]);
  const ids = (await query("SELECT id FROM influencer_coupons WHERE campaign_id = $1 AND shopify_discount_id IS NULL AND status = 'Draft'", [campaign.id])).rows.map((r) => r.id);
  await logAudit({ shop, actor, action: mode === "schedule" ? "campaign_scheduled" : "campaign_activated", entityType: "campaign",
    entityId: campaign.id, summary: `${mode === "schedule" ? "Scheduled" : "Activated"} campaign "${campaign.name}"`, affectedCount: ids.length });
  const job = ids.length ? await enqueueJob({ shop, type: "publish", campaignId: campaign.id, couponIds: ids, actor }) : null;
  return { status: mode === "schedule" ? "scheduled" : "active", job };
}

// ---------------- handlers ----------------

export async function listCampaigns(req, res) {
  await refreshTimeStatuses(req.shop);
  const campaigns = await campaignPerformance(req.shop, { status: req.query.status || undefined, search: req.query.search || undefined, from: req.query.from, to: req.query.to });
  return res.json({ success: true, campaigns });
}

/** Har code kitni baar use hua + usage limit (Shopify se). Shopify slow/fail ho to null: page apna saved data dikhata hai */
async function shopifyUsage(campaign) {
  if (!campaign.shopifyDiscountId) return null;
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), 4000); });
  try {
    const fetched = Promise.all([listRedeemCodes(campaign.shopifyDiscountId), fetchUsageLimit(campaign.shopifyDiscountId)])
      .then(([codes, limit]) => ({ codes, limit }));
    return await Promise.race([fetched, timeout]);
  } catch (error) {
    console.error("Code usage fetch error:", error.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getCampaignDetail(req, res) {
  await refreshTimeStatuses(req.shop);
  const campaign = await getCampaign(req.params.id);
  if (!campaign) return fail(res, 404, "Campaign not found.");
  const [stats, codeRows, jobs, usage] = await Promise.all([
    summary(req.shop, { campaignId: campaign.id }),
    listCampaignCodes(campaign.id),
    query("SELECT * FROM bulk_jobs WHERE campaign_id = $1 ORDER BY created_at DESC LIMIT 10", [campaign.id]).then((r) => r.rows),
    shopifyUsage(campaign),
  ]);
  // Shopify ka count thoda der se update hota hai, isliye orders se kam kabhi na dikhe
  const codes = codeRows.map((c) => ({ ...c, used: Math.max(usage?.codes.get(String(c.code).toUpperCase())?.usedCount ?? 0, Number(c.orders)) }));
  // Limit Shopify admin mein seedha badli gayi ho to wahi dikhe (aur Edit save karne par hate nahi)
  if (usage && usage.limit !== undefined) {
    campaign.discountConfig = { ...campaign.discountConfig, limitTotalUses: usage.limit !== null, usageLimit: usage.limit ?? "" };
  }
  const codeStats = codes.reduce((acc, c) => { acc[c.status] = (acc[c.status] || 0) + 1; acc.total += 1; return acc; }, { total: 0 });
  return res.json({
    success: true, campaign, codes, jobs, codeStats,
    stats: { orders: stats.orders, revenue: stats.revenue, discount: stats.discount, commission: stats.commission },
  });
}

export async function createCampaign(req, res) {
  const b = req.body || {};
  let action = ["draft", "schedule", "activate"].includes(b.action) ? b.action : "draft";
  // Chuni hui start date future ki hai to use badlo mat: campaign usi date par schedule hota hai
  if (action === "activate" && new Date(b.startsAt) > new Date()) action = "schedule";
  const kind = DISCOUNT_KINDS.includes(b.discountKind) ? b.discountKind : "basic";
  const assignments = normAssignments(b.influencers);
  const errors = [...validateDetails(b), ...validateDiscountConfig(kind, b.discountConfig || {})];
  if (action !== "draft" && !assignments.length) errors.push("Select at least one influencer to launch.");
  if (errors.length) return fail(res, 400, errors.join(" "), { errors });

  try {
    const created = await withTransaction(async (client) => {
      const campaign = await insertCampaign(client, req.shop, {
        name: String(b.name).trim(), description: b.description, campaignType: b.campaignType,
        startsAt: b.startsAt, endsAt: b.endsAt || null, discountKind: kind, discountConfig: b.discountConfig,
        codeSettings: cleanCodeSettings(b.codeSettings), createdBy: actorOf(req),
      });
      const result = assignments.length ? await addAssignments(client, req.shop, campaign, assignments) : { added: 0 };
      return { campaign, result };
    });
    await logAudit({ actor: actorOf(req), action: "campaign_created", entityType: "campaign", entityId: created.campaign.id,
      summary: `Created campaign "${created.campaign.name}" with ${created.result.added} influencer code(s)`, affectedCount: created.result.added });
    let launched = null;
    if (action !== "draft") launched = await launch(req.shop, created.campaign, action, actorOf(req));
    return res.status(201).json({ success: true, campaign: await getCampaign(created.campaign.id), job: launched?.job || null });
  } catch (error) {
    if (error.status) return fail(res, error.status, error.message, { details: error.details });
    throw error;
  }
}

export async function updateCampaign(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  const b = req.body || {};
  const merged = {
    name: b.name ?? c.name, description: b.description ?? c.description, campaignType: b.campaignType ?? c.campaignType,
    startsAt: b.startsAt ?? c.startsAt, endsAt: b.endsAt === undefined ? c.endsAt : b.endsAt,
    discountKind: c.discountKind, discountConfig: b.discountConfig ?? c.discountConfig,
    codeSettings: b.codeSettings ? cleanCodeSettings(b.codeSettings) : c.codeSettings,
  };
  if (b.discountKind && b.discountKind !== c.discountKind && c.shopifyDiscountId) {
    return fail(res, 400, "The discount type can't change after the campaign is in Shopify. Duplicate the campaign instead.");
  }
  if (b.discountKind && !c.shopifyDiscountId && DISCOUNT_KINDS.includes(b.discountKind)) merged.discountKind = b.discountKind;
  const errors = [...validateDetails(merged), ...validateDiscountConfig(merged.discountKind, merged.discountConfig)];
  if (errors.length) return fail(res, 400, errors.join(" "), { errors });

  // Shopify mein campaign hai to pehle wahan update (ek hi call — saare codes par lagta hai)
  if (c.shopifyDiscountId) {
    try {
      const started = c.status === "active" || c.status === "paused";
      const input = buildDiscountInput(merged.discountKind, merged.discountConfig, {
        title: merged.name,
        startsAt: new Date(started ? c.startsAt : merged.startsAt).toISOString(),
        endsAt: merged.endsAt ? new Date(merged.endsAt).toISOString() : null,
        previousConfig: c.discountConfig,
      });
      if (c.status === "paused" || c.status === "completed") delete input.startsAt; // band campaign ko chalu na karein
      if (c.status === "paused") delete input.endsAt;
      const state = await updateCampaignDiscount(merged.discountKind, c.shopifyDiscountId, input);
      merged.shopifyStatus = state.shopifyStatus;
    } catch (error) {
      await logAudit({ actor: actorOf(req), action: "campaign_update_failed", entityType: "campaign", entityId: c.id,
        summary: `Shopify rejected the update for "${c.name}": ${error.message}`, outcome: "failed" });
      return fail(res, 502, `Shopify rejected the update: ${error.message}`);
    }
  }
  const updated = await updateCampaignRow(c.id, merged);
  await query(
    `UPDATE influencer_coupons SET campaign_name = $2, campaign_config = $3,
            discount_value = CASE WHEN $4::numeric IS NULL THEN discount_value ELSE $4::numeric END, updated_at = now()
      WHERE campaign_id = $1`,
    [c.id, updated.name, JSON.stringify(updated.discountConfig), merged.discountKind === "basic" ? Number(updated.discountConfig.discountValue) || null : null]
  );
  if (updated.status === "completed" && updated.endsAt && new Date(updated.endsAt) > new Date()) {
    await updateCampaignRow(c.id, { status: "paused" });
  }
  await logAudit({ actor: actorOf(req), action: "campaign_updated", entityType: "campaign", entityId: c.id,
    summary: `Updated campaign "${updated.name}"${c.shopifyDiscountId ? " (rules pushed to Shopify for all codes)" : ""}`,
    details: { before: { name: c.name, startsAt: c.startsAt, endsAt: c.endsAt, discountConfig: c.discountConfig } } });
  return res.json({ success: true, campaign: await getCampaign(c.id) });
}

export async function launchCampaign(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  if (c.status !== "draft") return fail(res, 400, "Only draft campaigns can be launched.");
  const { n } = (await query("SELECT count(*)::int AS n FROM influencer_coupons WHERE campaign_id = $1", [c.id])).rows[0];
  if (!n) return fail(res, 400, "Add at least one influencer before launching.");
  try {
    return res.json({ success: true, ...(await launch(req.shop, c, req.body?.mode === "schedule" ? "schedule" : "activate", actorOf(req))) });
  } catch (error) {
    if (error.status) return fail(res, error.status, error.message);
    throw error;
  }
}

export async function pauseCampaign(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  if (!["active", "scheduled"].includes(c.status)) return fail(res, 400, "Only active or scheduled campaigns can be paused.");
  if (c.shopifyDiscountId) {
    try {
      const state = await deactivateCampaignDiscount(c.shopifyDiscountId);
      await updateCampaignRow(c.id, { shopifyStatus: state.shopifyStatus });
    } catch (error) {
      return fail(res, 502, `Shopify could not pause the campaign: ${error.message}`);
    }
  }
  await updateCampaignRow(c.id, { status: "paused" });
  const { rowCount } = await query("UPDATE influencer_coupons SET status = 'Inactive', updated_at = now() WHERE campaign_id = $1 AND shopify_discount_id IS NOT NULL", [c.id]);
  await logAudit({ actor: actorOf(req), action: "campaign_paused", entityType: "campaign", entityId: c.id, summary: `Paused campaign "${c.name}" — ${rowCount} code(s) stopped working`, affectedCount: rowCount });
  return res.json({ success: true });
}

export async function resumeCampaign(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  if (c.status !== "paused") return fail(res, 400, "Only paused campaigns can be resumed.");
  if (c.endsAt && new Date(c.endsAt) <= new Date()) return fail(res, 400, "The end date has passed. Edit the campaign to extend it first.");
  const future = new Date(c.startsAt) > new Date();
  if (c.shopifyDiscountId) {
    try {
      const state = await setCampaignWindow(c.discountKind, c.shopifyDiscountId, {
        startsAt: (future ? new Date(c.startsAt) : new Date()).toISOString(), endsAt: c.endsAt ? new Date(c.endsAt).toISOString() : null,
      });
      await updateCampaignRow(c.id, { shopifyStatus: state.shopifyStatus });
    } catch (error) {
      return fail(res, 502, `Shopify could not resume the campaign: ${error.message}`);
    }
  }
  await updateCampaignRow(c.id, { status: future ? "scheduled" : "active" });
  const { rowCount } = await query(
    "UPDATE influencer_coupons SET status = $2, updated_at = now() WHERE campaign_id = $1 AND shopify_discount_id IS NOT NULL",
    [c.id, future ? "Scheduled" : "Active"]
  );
  // Jo codes abhi Shopify mein nahi hain (draft) unhe publish karo
  const drafts = (await query("SELECT id FROM influencer_coupons WHERE campaign_id = $1 AND shopify_discount_id IS NULL AND status IN ('Draft', 'Failed')", [c.id])).rows.map((r) => r.id);
  const job = drafts.length ? await enqueueJob({ shop: req.shop, type: "publish", campaignId: c.id, couponIds: drafts, actor: actorOf(req) }) : null;
  await logAudit({ actor: actorOf(req), action: "campaign_resumed", entityType: "campaign", entityId: c.id, summary: `Resumed campaign "${c.name}" — ${rowCount} code(s) live again`, affectedCount: rowCount });
  return res.json({ success: true, job });
}

export async function completeCampaign(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  if (c.status === "completed") return fail(res, 400, "Campaign is already completed.");
  if (c.shopifyDiscountId && ["active", "scheduled"].includes(c.status)) {
    try { await deactivateCampaignDiscount(c.shopifyDiscountId); } catch (error) {
      return fail(res, 502, `Shopify could not end the campaign: ${error.message}`);
    }
  }
  const endsAt = c.endsAt && new Date(c.endsAt) < new Date() ? c.endsAt : new Date().toISOString();
  await updateCampaignRow(c.id, { status: "completed", endsAt, ...(c.shopifyDiscountId ? { shopifyStatus: "EXPIRED" } : {}) });
  const { rowCount } = await query("UPDATE influencer_coupons SET status = 'Expired', updated_at = now() WHERE campaign_id = $1 AND status IN ('Active', 'Scheduled', 'Inactive') AND shopify_discount_id IS NOT NULL", [c.id]);
  await logAudit({ actor: actorOf(req), action: "campaign_completed", entityType: "campaign", entityId: c.id, summary: `Completed campaign "${c.name}" and deactivated its codes`, affectedCount: rowCount });
  return res.json({ success: true });
}

export async function duplicateCampaign(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  const b = req.body || {};
  const startsAt = b.startsAt || new Date(Date.now() + 86400000).toISOString();
  const duration = c.endsAt ? new Date(c.endsAt) - new Date(c.startsAt) : null;
  const endsAt = b.endsAt !== undefined ? b.endsAt : (duration ? new Date(new Date(startsAt).getTime() + duration).toISOString() : null);
  const name = String(b.name || `${c.name} (copy)`).trim();
  const errors = validateDetails({ name, startsAt, endsAt });
  if (errors.length) return fail(res, 400, errors.join(" "));
  const assignments = (await query("SELECT influencer_id, commission_type, commission_value FROM influencer_coupons WHERE campaign_id = $1", [c.id])).rows
    .map((a) => ({ influencerId: String(a.influencer_id), commissionType: a.commission_type, commissionValue: a.commission_value, code: null }));
  try {
    const copy = await withTransaction(async (client) => {
      const nc = await insertCampaign(client, req.shop, {
        name, description: c.description, campaignType: c.campaignType, startsAt, endsAt, discountKind: c.discountKind,
        discountConfig: c.discountConfig,
        codeSettings: cleanCodeSettings({ ...c.codeSettings, style: c.codeSettings?.style === "legacy" || !c.codeSettings?.style ? "random" : c.codeSettings.style, ...(b.prefix !== undefined ? { prefix: b.prefix } : {}) }),
        createdBy: actorOf(req),
      });
      if (b.includeInfluencers !== false && assignments.length) await addAssignments(client, req.shop, nc, assignments);
      return nc;
    });
    await logAudit({ actor: actorOf(req), action: "campaign_duplicated", entityType: "campaign", entityId: copy.id, summary: `Duplicated "${c.name}" as "${copy.name}"`, details: { sourceId: c.id } });
    return res.status(201).json({ success: true, campaign: copy });
  } catch (error) {
    if (error.status) return fail(res, error.status, error.message);
    throw error;
  }
}

export async function saveAsTemplate(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  const name = String(req.body?.name || `${c.name} template`).trim();
  const { rows } = await query(
    "INSERT INTO campaign_templates (shop, name, description, config, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *",
    [req.shop, name, c.description, JSON.stringify({
      campaignType: c.campaignType, description: c.description, discountKind: c.discountKind, discountConfig: c.discountConfig,
      codeSettings: c.codeSettings, durationDays: c.endsAt ? Math.round((new Date(c.endsAt) - new Date(c.startsAt)) / 86400000) : null,
    }), actorOf(req)]
  );
  await logAudit({ actor: actorOf(req), action: "template_created", entityType: "template", entityId: rows[0].id, summary: `Saved template "${name}" from "${c.name}"` });
  return res.status(201).json({ success: true, template: rows[0] });
}

export async function deleteCampaign(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  if (c.shopifyDiscountId) return fail(res, 400, "This campaign exists in Shopify. Complete it instead (history is kept), or delete its codes first.");
  await query("DELETE FROM campaigns WHERE id = $1", [c.id]);
  await logAudit({ actor: actorOf(req), action: "campaign_deleted", entityType: "campaign", entityId: c.id, summary: `Deleted draft campaign "${c.name}"` });
  return res.json({ success: true });
}

// ---------------- bulk actions (campaign list) ----------------

const BULK_ACTIONS = ["activate", "deactivate", "add_tags", "remove_tags", "delete"];
const MAX_BULK = 100;
const reject = (message) => { throw Object.assign(new Error(message), { status: 400 }); };

/** Single-campaign handler ko bulk se chalata hai, taaki rules, Shopify calls aur audit log bilkul same rahein */
async function runSingle(handler, req, id, body = {}) {
  let status = 200;
  const res = { status(code) { status = code; return res; }, json: (data) => data };
  const out = await handler({ shop: req.shop, staff: req.staff, params: { id }, body }, res);
  if (status >= 400) throw Object.assign(new Error(out.message), { status });
  return out;
}

/** Shopify discount ke saath poora campaign delete. Orders wale campaign delete nahi hote (reports ki history) */
async function removeCampaign(req, c) {
  const { orders, jobs } = (await query(
    `SELECT (SELECT count(*) FROM influencer_orders o
              WHERE o.shop = $1 AND (o.campaign_id = $2 OR o.coupon_id IN (SELECT id FROM influencer_coupons WHERE campaign_id = $2)))::int AS orders,
            (SELECT count(*) FROM bulk_job_items i
               JOIN bulk_jobs j ON j.id = i.job_id
               JOIN influencer_coupons cc ON cc.id = i.coupon_id
              WHERE cc.campaign_id = $2 AND j.status IN ('queued', 'running'))::int AS jobs`,
    [req.shop, c.id]
  )).rows[0];
  if (orders) reject(`Has ${orders} order(s). Deactivate it instead so reporting history is kept.`);
  if (jobs) reject("Its codes are still being processed. Try again when that finishes.");
  if (c.shopifyDiscountId) {
    try { await deleteCampaignDiscount(c.shopifyDiscountId); } catch (error) {
      if (!/not exist|not found/i.test(error.message)) throw error;
    }
  }
  await withTransaction(async (client) => {
    await client.query(
      `DELETE FROM influencer_discount_assignments
        WHERE shop = $1 AND discount_code IN (SELECT coupon_code FROM influencer_coupons WHERE shop = $1 AND campaign_id = $2)`,
      [req.shop, c.id]
    );
    await client.query("DELETE FROM campaigns WHERE shop = $1 AND id = $2", [req.shop, c.id]);
  });
  await logAudit({ actor: actorOf(req), action: "campaign_deleted", entityType: "campaign", entityId: c.id,
    summary: `Deleted campaign "${c.name}"${c.shopifyDiscountId ? " and its Shopify discount" : ""}` });
}

async function applyBulkAction(req, action, c, tags) {
  if (action === "activate") {
    if (c.status === "paused") return runSingle(resumeCampaign, req, c.id);
    if (c.status === "completed") reject("Campaign is completed. Edit it to extend the end date first.");
    if (c.status !== "draft") reject(`Campaign is already ${c.status}.`);
    // Future start date badlo mat: campaign usi date par schedule hota hai
    return runSingle(launchCampaign, req, c.id, { mode: new Date(c.startsAt) > new Date() ? "schedule" : "activate" });
  }
  if (action === "deactivate") return runSingle(pauseCampaign, req, c.id);
  if (action === "delete") return removeCampaign(req, c);

  if (!c.shopifyDiscountId) reject("Not in Shopify yet. Activate it first, then change its tags.");
  const adding = action === "add_tags";
  await changeDiscountTags(c.shopifyDiscountId, adding ? "add" : "remove", tags);
  await logAudit({ actor: actorOf(req), action: adding ? "campaign_tags_added" : "campaign_tags_removed", entityType: "campaign", entityId: c.id,
    summary: `${adding ? "Added" : "Removed"} tag(s) ${tags.join(", ")} ${adding ? "to" : "from"} "${c.name}"` });
  return null;
}

/** { action, campaignIds, tags?, confirm? } — har campaign ka alag result, ek fail ho to baaki chalte rehte hain */
export async function bulkCampaignAction(req, res) {
  const { action, campaignIds, confirm } = req.body || {};
  if (!BULK_ACTIONS.includes(action)) return fail(res, 400, "Unknown action.");
  const ids = [...new Set((Array.isArray(campaignIds) ? campaignIds : []).filter(isValidId))];
  if (!ids.length) return fail(res, 400, "Select at least one campaign.");
  if (ids.length > MAX_BULK) return fail(res, 400, `Select up to ${MAX_BULK} campaigns at a time.`);
  if (action === "delete" && confirm !== "DELETE") return fail(res, 400, 'Type "DELETE" to confirm deletion.');
  const tags = [...new Set((Array.isArray(req.body.tags) ? req.body.tags : []).map((t) => String(t).trim()).filter(Boolean))];
  if (action.endsWith("_tags") && !tags.length) return fail(res, 400, "Enter at least one tag.");

  await refreshTimeStatuses(req.shop);
  const results = [];
  for (const id of ids) {
    const c = await getCampaign(id);
    if (!c) { results.push({ id, name: "Campaign", ok: false, error: "Campaign not found." }); continue; }
    try {
      const out = await applyBulkAction(req, action, c, tags);
      results.push({ id, name: c.name, ok: true, jobId: out?.job?.id || null });
    } catch (error) {
      if (!error.status) console.error(`Bulk ${action} failed for campaign ${id}:`, error.message);
      results.push({ id, name: c.name, ok: false, error: error.message });
    }
  }
  return res.json({ success: true, results });
}

export async function addInfluencersToCampaign(req, res) {
  const c = await getCampaign(req.params.id);
  if (!c) return fail(res, 404, "Campaign not found.");
  if (c.status === "completed") return fail(res, 400, "Campaign is completed. Extend its end date first.");
  const assignments = normAssignments(req.body?.influencers);
  if (!assignments.length) return fail(res, 400, "Select at least one influencer.");
  try {
    const result = await withTransaction((client) => addAssignments(client, req.shop, c, assignments));
    const job = ["active", "scheduled", "paused"].includes(c.status) && result.couponIds.length
      ? await enqueueJob({ shop: req.shop, type: "publish", campaignId: c.id, couponIds: result.couponIds, actor: actorOf(req) })
      : null;
    await logAudit({ actor: actorOf(req), action: "campaign_influencers_added", entityType: "campaign", entityId: c.id,
      summary: `Added ${result.added} influencer(s) to "${c.name}"${result.skipped ? ` (${result.skipped} already in it)` : ""}`, affectedCount: result.added });
    return res.json({ success: true, ...result, job });
  } catch (error) {
    if (error.status) return fail(res, error.status, error.message, { details: error.details });
    throw error;
  }
}

export async function updateCodeCommission(req, res) {
  const type = COMMISSION_TYPES.includes(req.body?.commissionType) ? req.body.commissionType : "none";
  const value = Math.max(0, Number(req.body?.commissionValue) || 0);
  const { rows } = await query(
    `UPDATE influencer_coupons SET commission_type = $3, commission_value = $4, updated_at = now()
      WHERE shop = $1 AND id = $2 AND campaign_id = $5 RETURNING coupon_code`,
    [req.shop, req.params.couponId, type, value, req.params.id]
  );
  if (!rows.length) return fail(res, 404, "Code not found in this campaign.");
  await logAudit({ actor: actorOf(req), action: "commission_updated", entityType: "campaign", entityId: req.params.id,
    summary: `Commission for ${rows[0].coupon_code} set to ${type === "none" ? "none" : `${value}${type === "percentage" ? "%" : " per order"}`}` });
  return res.json({ success: true });
}

export async function removeDraftCode(req, res) {
  const coupon = (await query("SELECT * FROM influencer_coupons WHERE shop = $1 AND id = $2 AND campaign_id = $3", [req.shop, req.params.couponId, req.params.id])).rows[0];
  if (!coupon) return fail(res, 404, "Code not found in this campaign.");
  if (coupon.shopify_discount_id) return fail(res, 400, "This code is in Shopify. Use Delete on the Discount codes tab (or deactivate it to keep history).");
  await query("DELETE FROM influencer_coupons WHERE id = $1", [coupon.id]);
  await logAudit({ actor: actorOf(req), action: "campaign_influencer_removed", entityType: "campaign", entityId: req.params.id, summary: `Removed draft code ${coupon.coupon_code} from the campaign` });
  return res.json({ success: true });
}
