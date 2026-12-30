import { EventEmitter } from "node:events";
import { query } from "../db/pool.js";
import { runWithShop } from "../lib/tenantContext.js";
import { logAudit, notify } from "../db/repositories/audit.js";
import { getCampaign, updateCampaignRow } from "../db/repositories/campaigns.js";
import {
  buildDiscountInput, createCampaignDiscount, addRedeemCodes, deleteRedeemCodes, listRedeemCodes,
  deactivateCampaignDiscount, deleteCampaignDiscount, setCampaignWindow, fetchCampaignDiscount, toCouponStatus,
} from "./campaignDiscountService.js";
import { importPastOrders } from "./orderAttributionService.js";

/**
 * Bulk jobs — PostgreSQL mein saved queue + app process ke andar worker.
 * Koi cron nahi: job banate hi worker turant uthata hai, restart ke baad adhoore jobs resume hote hain.
 * Har record (code) ka alag result save hota hai, taaki "100 mein se 96 success" jaisa sach dikhe.
 */

const bus = new EventEmitter();
let started = false;

export const JOB_LABELS = {
  publish: "Publish codes to Shopify",
  activate: "Activate codes",
  deactivate: "Deactivate codes",
  delete: "Delete codes",
  sync: "Sync codes from Shopify",
  import_orders: "Import past orders",
};

export async function enqueueJob({ shop, type, campaignId = null, couponIds = [], params = {}, actor = "System" }) {
  const { rows } = await query(
    `INSERT INTO bulk_jobs (shop, job_type, campaign_id, params, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [shop, type, campaignId, JSON.stringify(params), actor]
  );
  const job = rows[0];
  if (couponIds.length) {
    await query(
      `INSERT INTO bulk_job_items (job_id, coupon_id, label)
       SELECT $1, c.id, c.coupon_code FROM influencer_coupons c WHERE c.shop = $2 AND c.id = ANY($3::uuid[])`,
      [job.id, shop, couponIds]
    );
  }
  const total = (await query("SELECT count(*)::int AS n FROM bulk_job_items WHERE job_id = $1", [job.id])).rows[0].n;
  await query("UPDATE bulk_jobs SET total = $2 WHERE id = $1", [job.id, total]);
  job.total = total;
  await logAudit({
    shop, actor, action: `bulk_${type}_started`, entityType: campaignId ? "campaign" : "bulk_job",
    entityId: campaignId || job.id, summary: `${JOB_LABELS[type]} started for ${total} record(s)`,
    outcome: "info", affectedCount: total, details: { jobId: job.id },
  });
  bus.emit("job");
  return job;
}

export async function retryJob(shop, jobId, actor) {
  const old = (await query("SELECT * FROM bulk_jobs WHERE id = $1 AND shop = $2", [jobId, shop])).rows[0];
  if (!old) return null;
  const items = (await query(
    "SELECT coupon_id FROM bulk_job_items WHERE job_id = $1 AND status = 'failed' AND retryable AND coupon_id IS NOT NULL",
    [jobId]
  )).rows;
  if (!items.length) return { error: "No retryable failures in this job." };
  return enqueueJob({
    shop, type: old.job_type, campaignId: old.campaign_id, couponIds: items.map((i) => i.coupon_id),
    params: { ...old.params, retryOf: old.id }, actor,
  });
}

export async function cancelJob(shop, jobId) {
  const { rows } = await query(
    `UPDATE bulk_jobs SET status = 'cancelled', finished_at = now()
      WHERE id = $1 AND shop = $2 AND status IN ('queued', 'running') RETURNING *`,
    [jobId, shop]
  );
  return rows[0] || null;
}

export function startJobWorker() {
  if (started) return;
  started = true;
  query("UPDATE bulk_jobs SET status = 'queued' WHERE status = 'running'")
    .catch((e) => console.error("Job resume failed:", e.message))
    .finally(loop);
}

async function loop() {
  for (;;) {
    let job = null;
    try {
      job = (await query(
        `UPDATE bulk_jobs SET status = 'running', started_at = COALESCE(started_at, now())
          WHERE id = (SELECT id FROM bulk_jobs WHERE status = 'queued' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
          RETURNING *`
      )).rows[0];
      if (!job) { await waitForWork(); continue; }
      await runWithShop(job.shop, () => runJob(job));
    } catch (error) {
      console.error("Job worker error:", error);
      if (job) await query("UPDATE bulk_jobs SET status = 'failed', finished_at = now() WHERE id = $1", [job.id]).catch(() => {});
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

function waitForWork() {
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); bus.off("job", done); resolve(); };
    const timer = setTimeout(done, Number(process.env.JOB_POLL_MS || 5000));
    bus.once("job", done);
  });
}

async function runJob(job) {
  if (job.job_type === "import_orders") {
    try {
      const result = await importPastOrders(job.shop, job.params || {});
      await query("UPDATE bulk_jobs SET status = 'completed', total = $2, succeeded = $2, finished_at = now() WHERE id = $1", [job.id, result.matched]);
      await logAudit({ shop: job.shop, actor: job.created_by, action: "orders_imported", entityType: "bulk_job", entityId: job.id,
        summary: `Imported ${result.matched} order(s) that used Discountly codes (scanned ${result.scanned})`, affectedCount: result.matched });
    } catch (error) {
      await query("UPDATE bulk_jobs SET status = 'failed', finished_at = now(), params = params || $2 WHERE id = $1",
        [job.id, JSON.stringify({ error: error.message })]);
      await notify({ shop: job.shop, kind: "job_failed", title: "Order import failed", message: error.message, link: `/jobs/${job.id}`, dedupeKey: `job-${job.id}` });
    }
    return;
  }

  const { rows: items } = await query(
    `SELECT i.id AS item_id, c.* FROM bulk_job_items i
       JOIN influencer_coupons c ON c.id = i.coupon_id
      WHERE i.job_id = $1 AND i.status = 'pending' ORDER BY i.label`,
    [job.id]
  );
  await query(
    "UPDATE bulk_job_items SET status = 'failed', error = 'Code no longer exists', retryable = false WHERE job_id = $1 AND status = 'pending' AND coupon_id NOT IN (SELECT id FROM influencer_coupons)",
    [job.id]
  );

  // Ek campaign = ek Shopify discount, isliye campaign-wise group karke process karte hain
  const groups = new Map();
  for (const item of items) {
    const key = item.campaign_id || "none";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  let cancelled = false;
  for (const [campaignId, group] of groups) {
    const status = (await query("SELECT status FROM bulk_jobs WHERE id = $1", [job.id])).rows[0]?.status;
    if (status === "cancelled") { cancelled = true; break; }

    let results;
    try {
      const campaign = campaignId === "none" ? null : await getCampaign(campaignId, job.shop);
      if (!campaign) throw Object.assign(new Error("This code is not linked to a campaign. Manage it from Discounts."), { retryable: false });
      results = await HANDLERS[job.job_type](campaign, group);
    } catch (error) {
      results = new Map(group.map((c) => [c.id, { ok: false, error: error.message, retryable: error.retryable !== false }]));
    }
    for (const c of group) {
      const r = results.get(c.id) || { ok: false, error: "No result returned", retryable: true };
      await query(
        "UPDATE bulk_job_items SET status = $2, error = $3, retryable = $4, updated_at = now() WHERE id = $1",
        [c.item_id, r.ok ? "success" : "failed", r.ok ? null : String(r.error).slice(0, 1000), r.ok ? true : r.retryable !== false]
      );
      if (!r.ok) await query("UPDATE influencer_coupons SET last_error = $2, updated_at = now() WHERE id = $1", [c.id, String(r.error).slice(0, 1000)]);
    }
    await query(
      `UPDATE bulk_jobs SET succeeded = (SELECT count(*) FROM bulk_job_items WHERE job_id = $1 AND status = 'success'),
                            failed = (SELECT count(*) FROM bulk_job_items WHERE job_id = $1 AND status = 'failed')
        WHERE id = $1`,
      [job.id]
    );
  }

  if (cancelled) {
    await query("UPDATE bulk_job_items SET status = 'skipped', error = 'Job cancelled' WHERE job_id = $1 AND status = 'pending'", [job.id]);
  }
  const fin = (await query("SELECT * FROM bulk_jobs WHERE id = $1", [job.id])).rows[0];
  const finalStatus = cancelled ? "cancelled" : fin.failed === 0 ? "completed" : fin.succeeded === 0 ? "failed" : "partial";
  await query("UPDATE bulk_jobs SET status = $2, finished_at = now() WHERE id = $1", [job.id, finalStatus]);

  await logAudit({
    shop: job.shop, actor: job.created_by, action: `bulk_${job.job_type}_finished`,
    entityType: job.campaign_id ? "campaign" : "bulk_job", entityId: job.campaign_id || job.id,
    summary: `${JOB_LABELS[job.job_type]}: ${fin.succeeded} of ${fin.total} succeeded${fin.failed ? `, ${fin.failed} failed` : ""}${cancelled ? " (cancelled)" : ""}`,
    outcome: finalStatus === "completed" ? "success" : finalStatus === "partial" ? "partial" : finalStatus === "cancelled" ? "info" : "failed",
    affectedCount: fin.succeeded, details: { jobId: job.id, succeeded: fin.succeeded, failed: fin.failed, total: fin.total },
  });
  if (fin.failed > 0) {
    await notify({
      shop: job.shop, kind: "job_failed", title: `${JOB_LABELS[job.job_type]}: ${fin.failed} failed`,
      message: `${fin.succeeded} of ${fin.total} records succeeded. Review the reasons and retry eligible failures.`,
      link: `/jobs/${job.id}`, dedupeKey: `job-${job.id}`,
    });
  }
}

// ---------------- handlers (ek campaign ke codes) ----------------

const iso = (d) => (d ? new Date(d).toISOString() : null);
const nodeIsOn = (campaign) => ["active", "scheduled"].includes(campaign.status);
const codeTaken = (msg) => /taken|already exists|must be unique|unique/i.test(String(msg));

async function setCoupon(id, fields) {
  const sets = [];
  const params = [id];
  for (const [col, v] of Object.entries(fields)) { params.push(v); sets.push(`${col} = $${params.length}`); }
  await query(`UPDATE influencer_coupons SET ${sets.join(", ")}, updated_at = now(), synced_at = now() WHERE id = $1`, params);
}

// "Shopify mein hai" = shopify_discount_id set hai (purane coupons ka redeem_code_id save nahi tha)
const isRemote = (c) => Boolean(c.shopify_discount_id);

async function inShopifyCoupons(campaignId) {
  return (await query("SELECT * FROM influencer_coupons WHERE campaign_id = $1 AND shopify_discount_id IS NOT NULL", [campaignId])).rows;
}

/** Redeem code IDs chahiye (delete ke liye) — save na hon to Shopify se code ke naam se nikaalo */
async function resolveRedeemIds(campaign, coupons) {
  const missing = coupons.filter((c) => !c.redeem_code_id);
  const map = missing.length ? await listRedeemCodes(campaign.shopifyDiscountId) : new Map();
  return coupons.map((c) => c.redeem_code_id || map.get(c.coupon_code)?.id).filter(Boolean);
}

/** Campaign ka Shopify discount banata hai (pehle code ke saath). Code clash ho to agla code try. */
async function ensureCampaignNode(campaign, candidates, results) {
  if (campaign.shopifyDiscountId) return campaign;
  for (const coupon of candidates) {
    try {
      const input = buildDiscountInput(campaign.discountKind, campaign.discountConfig, {
        title: campaign.name, code: coupon.coupon_code,
        startsAt: iso(campaign.startsAt), endsAt: iso(campaign.endsAt),
      });
      const node = await createCampaignDiscount(campaign.discountKind, input);
      const updated = await updateCampaignRow(campaign.id, { shopifyDiscountId: node.id, shopifyStatus: node.shopifyStatus, lastError: null }, campaign.shop);
      const codes = await listRedeemCodes(node.id);
      await setCoupon(coupon.id, {
        redeem_code_id: codes.get(coupon.coupon_code)?.id || null, shopify_discount_id: node.id,
        status: toCouponStatus(node.shopifyStatus), last_error: null,
      });
      results.set(coupon.id, { ok: true });
      return updated;
    } catch (error) {
      // Sirf Shopify ka "code taken" error — DB unique errors ko code clash na samjhein
      if (error.name === "ShopifyApiError" && codeTaken(error.message)) {
        await setCoupon(coupon.id, { status: "Failed", last_error: `Code ${coupon.coupon_code} already exists in Shopify.` });
        results.set(coupon.id, { ok: false, error: `Code ${coupon.coupon_code} already exists in Shopify. Change the code and retry.`, retryable: false });
        continue;
      }
      await updateCampaignRow(campaign.id, { lastError: error.message }, campaign.shop);
      throw error;
    }
  }
  return campaign; // koi code nahi chala
}

async function addCodes(campaign, coupons, results, status) {
  const pending = coupons.filter((c) => !results.has(c.id) && !isRemote(c));
  if (!pending.length || !campaign.shopifyDiscountId) return;
  const added = await addRedeemCodes(campaign.shopifyDiscountId, pending.map((c) => c.coupon_code));
  for (const c of pending) {
    const r = added.get(c.coupon_code);
    if (r?.redeemCodeId) {
      await setCoupon(c.id, { redeem_code_id: r.redeemCodeId, shopify_discount_id: campaign.shopifyDiscountId, status, last_error: null });
      results.set(c.id, { ok: true });
    } else {
      await setCoupon(c.id, { status: "Failed", last_error: r?.error || "Shopify did not add this code." });
      results.set(c.id, { ok: false, error: r?.error || "Shopify did not add this code.", retryable: !codeTaken(r?.error) });
    }
  }
}

const HANDLERS = {
  async publish(campaign, coupons) {
    const results = new Map();
    const pending = coupons.filter((c) => !isRemote(c));
    coupons.filter(isRemote).forEach((c) => results.set(c.id, { ok: true }));
    const node = await ensureCampaignNode({ ...campaign }, pending, results);
    if (!node.shopifyDiscountId) return results;
    const status = !nodeIsOn(node) ? "Inactive" : node.status === "scheduled" ? "Scheduled" : "Active";
    await addCodes(node, pending, results, status);
    return results;
  },

  async activate(campaign, coupons) {
    const results = new Map();
    if (campaign.endsAt && new Date(campaign.endsAt) <= new Date()) {
      coupons.forEach((c) => results.set(c.id, { ok: false, error: "Campaign end date has passed. Extend the end date first.", retryable: false }));
      return results;
    }
    let node = { ...campaign };
    // Start date future ki hai to wahi rakho: codes us date tak "Scheduled" rahenge
    const future = new Date(campaign.startsAt) > new Date();
    const campaignStatus = future ? "scheduled" : "active";
    const codeStatus = future ? "Scheduled" : "Active";

    if (!node.shopifyDiscountId) {
      // Draft campaign ke code activate = campaign launch (ya start date par schedule)
      node = await updateCampaignRow(campaign.id, { status: campaignStatus }, campaign.shop);
      node = await ensureCampaignNode(node, coupons, results);
      if (!node.shopifyDiscountId) return results;
      await addCodes(node, coupons, results, codeStatus);
      return results;
    }

    if (!nodeIsOn(node)) {
      // Campaign band hai: jo codes select nahi hue unhe Shopify se hatao taaki woh active na ho jaayen
      const targetIds = new Set(coupons.map((c) => c.id));
      const others = (await inShopifyCoupons(node.id)).filter((c) => !targetIds.has(c.id));
      if (others.length) {
        await deleteRedeemCodes(node.shopifyDiscountId, await resolveRedeemIds(node, others));
        for (const c of others) await setCoupon(c.id, { redeem_code_id: null, shopify_discount_id: null, status: "Inactive" });
      }
      await addCodes(node, coupons, results, codeStatus);
      const state = await setCampaignWindow(node.discountKind, node.shopifyDiscountId, {
        startsAt: future ? iso(node.startsAt) : new Date().toISOString(), endsAt: iso(node.endsAt),
      });
      await updateCampaignRow(node.id, { status: campaignStatus, shopifyStatus: state.shopifyStatus }, campaign.shop);
      for (const c of coupons) {
        if (!results.has(c.id)) { await setCoupon(c.id, { status: codeStatus, last_error: null }); results.set(c.id, { ok: true }); }
      }
      return results;
    }

    await addCodes(node, coupons, results, node.status === "scheduled" ? "Scheduled" : "Active");
    for (const c of coupons) {
      if (!results.has(c.id)) { await setCoupon(c.id, { status: node.status === "scheduled" ? "Scheduled" : "Active" }); results.set(c.id, { ok: true }); }
    }
    return results;
  },

  async deactivate(campaign, coupons) {
    const results = new Map();
    const local = coupons.filter((c) => !isRemote(c));
    for (const c of local) { await setCoupon(c.id, { status: "Inactive" }); results.set(c.id, { ok: true }); }
    const targets = coupons.filter(isRemote);
    if (!targets.length || !campaign.shopifyDiscountId) {
      targets.forEach((c) => results.set(c.id, { ok: false, error: "Campaign discount is missing in Shopify. Run Sync.", retryable: false }));
      return results;
    }

    const targetIds = new Set(targets.map((c) => c.id));
    const remainingLive = (await inShopifyCoupons(campaign.id))
      .filter((c) => !targetIds.has(c.id) && ["Active", "Scheduled"].includes(c.status));

    if (!remainingLive.length || !nodeIsOn(campaign)) {
      // Saare live codes band ho rahe hain: poora campaign discount deactivate (codes Shopify mein rehte hain)
      if (nodeIsOn(campaign)) {
        const state = await deactivateCampaignDiscount(campaign.shopifyDiscountId);
        await updateCampaignRow(campaign.id, { status: "paused", shopifyStatus: state.shopifyStatus }, campaign.shop);
        await logAudit({ shop: campaign.shop, action: "campaign_paused", entityType: "campaign", entityId: campaign.id,
          summary: `Campaign "${campaign.name}" paused because all of its live codes were deactivated`, outcome: "info" });
      }
      for (const c of await inShopifyCoupons(campaign.id)) await setCoupon(c.id, { status: "Inactive" });
      targets.forEach((c) => results.set(c.id, { ok: true }));
      return results;
    }

    await deleteRedeemCodes(campaign.shopifyDiscountId, await resolveRedeemIds(campaign, targets));
    const still = await listRedeemCodes(campaign.shopifyDiscountId);
    for (const c of targets) {
      if (still.has(c.coupon_code)) {
        results.set(c.id, { ok: false, error: "Shopify did not remove this code.", retryable: true });
      } else {
        await setCoupon(c.id, { redeem_code_id: null, shopify_discount_id: null, status: "Inactive", last_error: null });
        results.set(c.id, { ok: true });
      }
    }
    return results;
  },

  async delete(campaign, coupons) {
    const results = new Map();
    const withOrders = new Map((await query(
      "SELECT coupon_id, count(*)::int AS n FROM influencer_orders WHERE coupon_id = ANY($1::uuid[]) GROUP BY coupon_id",
      [coupons.map((c) => c.id)]
    )).rows.map((r) => [r.coupon_id, r.n]));
    const deletable = [];
    for (const c of coupons) {
      if (withOrders.get(c.id)) {
        results.set(c.id, { ok: false, retryable: false, error: `Has ${withOrders.get(c.id)} attributed order(s). Deactivate it instead so reporting history is kept.` });
      } else deletable.push(c);
    }
    const remote = deletable.filter(isRemote);
    if (remote.length && campaign.shopifyDiscountId) {
      const all = await inShopifyCoupons(campaign.id);
      if (all.length <= remote.length) {
        // Shopify discount ka aakhri code: poora discount hatao
        try { await deleteCampaignDiscount(campaign.shopifyDiscountId); } catch (e) { if (!/not exist|not found/i.test(e.message)) throw e; }
        await updateCampaignRow(campaign.id, { shopifyDiscountId: null, shopifyStatus: null, status: campaign.status === "draft" ? "draft" : "paused" }, campaign.shop);
        await query("UPDATE influencer_coupons SET redeem_code_id = NULL, shopify_discount_id = NULL, status = 'Inactive' WHERE campaign_id = $1 AND shopify_discount_id IS NOT NULL", [campaign.id]);
      } else {
        await deleteRedeemCodes(campaign.shopifyDiscountId, await resolveRedeemIds(campaign, remote));
      }
    }
    for (const c of deletable) {
      await query("DELETE FROM influencer_discount_assignments WHERE shop = $1 AND discount_code = $2", [c.shop, c.coupon_code]);
      await query("DELETE FROM influencer_coupons WHERE id = $1", [c.id]);
      results.set(c.id, { ok: true });
    }
    return results;
  },

  async sync(campaign, coupons) {
    const results = await syncCoupons(campaign, coupons);
    // Jo codes Shopify se padh liye, unhe "synced" mark karo (koi naya badlav updated_at badha dega)
    const done = coupons.filter((c) => results.get(c.id)?.ok).map((c) => c.id);
    if (done.length) await query("UPDATE influencer_coupons SET last_synced_at = updated_at WHERE id = ANY($1::uuid[])", [done]);
    return results;
  },
};

async function syncCoupons(campaign, coupons) {
  const results = new Map();
  if (!campaign.shopifyDiscountId) {
    coupons.forEach((c) => results.set(c.id, { ok: true }));
    return results;
  }
  const node = await fetchCampaignDiscount(campaign.shopifyDiscountId);
  if (!node) {
    await updateCampaignRow(campaign.id, { shopifyDiscountId: null, shopifyStatus: null, status: "completed", lastError: "Discount was deleted in Shopify" }, campaign.shop);
    for (const c of coupons) {
      await setCoupon(c.id, { redeem_code_id: null, shopify_discount_id: null, status: "Inactive", last_error: "Discount was deleted in Shopify" });
      results.set(c.id, { ok: true });
    }
    return results;
  }
  await updateCampaignRow(campaign.id, { shopifyStatus: node.shopifyStatus }, campaign.shop);
  const codes = await listRedeemCodes(campaign.shopifyDiscountId);
  for (const c of coupons) {
    const remote = codes.get(c.coupon_code);
    if (remote) {
      const status = !nodeIsOn(campaign) && node.shopifyStatus === "EXPIRED" ? "Inactive" : toCouponStatus(node.shopifyStatus);
      await setCoupon(c.id, { redeem_code_id: remote.id, shopify_discount_id: campaign.shopifyDiscountId, status, last_error: null });
    } else {
      await setCoupon(c.id, { redeem_code_id: null, shopify_discount_id: null, status: c.status === "Draft" ? "Draft" : "Inactive" });
    }
    results.set(c.id, { ok: true });
  }
  return results;
}
