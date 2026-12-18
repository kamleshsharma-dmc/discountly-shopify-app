import { query } from "../db/pool.js";
import { attributeOrderFromWebhook } from "../services/orderAttributionService.js";
import { fetchCampaignDiscount, toCouponStatus } from "../services/campaignDiscountService.js";
import { logAudit } from "../db/repositories/audit.js";
import { deleteCouponsByDiscountIds } from "../db/repositories/coupons.js";
import { deleteAssignmentsByDiscountIds } from "../db/repositories/assignments.js";

// verifyShopifyWebhook pehle HMAC check karke req.shop set karta hai.

/** orders/create, orders/updated, orders/cancelled — influencer + campaign attribution */
export async function handleOrderWebhook(req, res) {
  try {
    const order = JSON.parse(req.body.toString("utf8"));
    const saved = await attributeOrderFromWebhook(req.shop, order);
    return res.status(200).json({ success: true, savedRecords: saved });
  } catch (error) {
    console.error("Order webhook error:", error);
    return res.status(500).json({ success: false, message: "Failed to process order." });
  }
}

function discountIdCandidates(payload) {
  const raw = String(payload?.admin_graphql_api_id || payload?.id || "").trim();
  const numeric = raw.match(/(\d+)$/)?.[1];
  return numeric ? [`gid://shopify/DiscountCodeNode/${numeric}`, raw, numeric] : [raw];
}

/**
 * discounts/update — admin ne Shopify mein seedha campaign discount badla (activate/deactivate/dates).
 * Discountly status Shopify ke saath align karta hai aur audit log likhta hai.
 */
export async function handleDiscountUpdated(req, res) {
  try {
    const payload = JSON.parse(req.body.toString("utf8"));
    const ids = discountIdCandidates(payload);
    const campaign = (await query("SELECT * FROM campaigns WHERE shop = $1 AND shopify_discount_id = ANY($2::text[])", [req.shop, ids])).rows[0];
    if (!campaign) return res.status(200).end();

    const state = await fetchCampaignDiscount(campaign.shopify_discount_id);
    if (!state) return res.status(200).end();
    const now = new Date();
    let status = campaign.status;
    if (state.shopifyStatus === "ACTIVE") status = "active";
    else if (state.shopifyStatus === "SCHEDULED") status = "scheduled";
    else if (state.shopifyStatus === "EXPIRED") status = state.endsAt && new Date(state.endsAt) <= now && campaign.ends_at && new Date(campaign.ends_at) <= now ? "completed" : "paused";

    await query(
      `UPDATE campaigns SET status = $2, shopify_status = $3, starts_at = COALESCE($4, starts_at), ends_at = $5, updated_at = now() WHERE id = $1`,
      [campaign.id, status, state.shopifyStatus, state.startsAt, status === "paused" ? campaign.ends_at : state.endsAt]
    );
    const couponStatus = status === "paused" ? "Inactive" : status === "completed" ? "Expired" : toCouponStatus(state.shopifyStatus);
    await query("UPDATE influencer_coupons SET status = $2, updated_at = now() WHERE campaign_id = $1 AND shopify_discount_id IS NOT NULL", [campaign.id, couponStatus]);
    if (status !== campaign.status) {
      await logAudit({ shop: req.shop, actor: "Shopify admin", action: "campaign_changed_in_shopify", entityType: "campaign", entityId: campaign.id,
        summary: `Campaign "${campaign.name}" was changed directly in Shopify: ${campaign.status} → ${status}`, outcome: "info" });
    }
    return res.status(200).end();
  } catch (error) {
    console.error("discounts/update webhook error:", error);
    return res.status(500).end();
  }
}

/**
 * discounts/delete — campaign discount Shopify se delete hua: codes history ke saath rehte hain
 * (Inactive), campaign "completed". Purane non-campaign coupons pehle jaise delete hote hain.
 */
export async function handleDiscountDeletedV2(req, res) {
  try {
    const payload = JSON.parse(req.body.toString("utf8"));
    const ids = discountIdCandidates(payload);
    const campaign = (await query("SELECT * FROM campaigns WHERE shop = $1 AND shopify_discount_id = ANY($2::text[])", [req.shop, ids])).rows[0];
    if (campaign) {
      await query("UPDATE campaigns SET shopify_discount_id = NULL, shopify_status = NULL, status = 'completed', last_error = 'Deleted in Shopify admin', updated_at = now() WHERE id = $1", [campaign.id]);
      await query("UPDATE influencer_coupons SET redeem_code_id = NULL, shopify_discount_id = NULL, status = 'Inactive', last_error = 'Discount deleted in Shopify admin', updated_at = now() WHERE campaign_id = $1", [campaign.id]);
      await logAudit({ shop: req.shop, actor: "Shopify admin", action: "campaign_deleted_in_shopify", entityType: "campaign", entityId: campaign.id,
        summary: `The Shopify discount for "${campaign.name}" was deleted in Shopify admin. Codes kept for reporting.`, outcome: "info" });
    } else {
      const candidates = [...ids, ...ids.map((id) => id.replace("DiscountCodeNode", "DiscountAutomaticNode"))];
      await Promise.all([deleteCouponsByDiscountIds(candidates), deleteAssignmentsByDiscountIds(candidates)]);
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("discounts/delete webhook error:", error);
    return res.status(500).json({ success: false });
  }
}
