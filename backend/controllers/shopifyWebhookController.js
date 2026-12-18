
import crypto from "crypto";
import { isValidShop } from "../lib/shopifyConfig.js";
import { runWithShop } from "../lib/tenantContext.js";

import {
    deleteAssignmentsByDiscountIds,
    findAssignmentsByCodes,
} from "../db/repositories/assignments.js";
import { upsertInfluencerOrder } from "../db/repositories/orders.js";
import { deleteCouponsByDiscountIds } from "../db/repositories/coupons.js";

// ========================================
// VERIFY SHOPIFY WEBHOOK HMAC
// ========================================

export function verifyShopifyWebhook(req, res, next) {
    try {
        const secret = process.env.SHOPIFY_API_SECRET;

        if (!secret) {
            console.error("SHOPIFY_API_SECRET is missing.");

            return res.status(500).json({
                success: false,
                message: "Webhook secret is not configured.",
            });
        }

        const hmacHeader = req.get("X-Shopify-Hmac-Sha256");

        if (!hmacHeader || !Buffer.isBuffer(req.body)) {
            console.error("Invalid webhook body or HMAC header.");

            return res.status(401).json({
                success: false,
                message: "Invalid webhook request.",
            });
        }

        const generatedHmac = crypto
            .createHmac("sha256", secret)
            .update(req.body)
            .digest("base64");

        const receivedBuffer = Buffer.from(hmacHeader, "base64");
        const generatedBuffer = Buffer.from(generatedHmac, "base64");

        if (
            receivedBuffer.length !== generatedBuffer.length ||
            !crypto.timingSafeEqual(receivedBuffer, generatedBuffer)
        ) {
            console.error("Shopify webhook HMAC verification failed.");

            return res.status(401).json({
                success: false,
                message: "Shopify webhook signature verification failed.",
            });
        }

        // Kaunse store ka webhook hai — usi ke data par kaam hoga
        const shop = req.get("X-Shopify-Shop-Domain");

        if (!isValidShop(shop)) {
            return res.status(400).json({
                success: false,
                message: "Invalid or missing X-Shopify-Shop-Domain header.",
            });
        }

        req.shop = shop;

        return runWithShop(shop, () => next());

    } catch (error) {
        console.error("Webhook HMAC Error:", error);

        return res.status(500).json({
            success: false,
            message: "Webhook verification failed.",
        });
    }
}

// ========================================
// HANDLE SHOPIFY ORDERS CREATE WEBHOOK
// ========================================

export async function handleOrderCreated(req, res) {
    try {
        // STEP 1: Validate request body

        if (!Buffer.isBuffer(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Invalid webhook body. Expected raw Buffer.",
            });
        }

        // STEP 2: Parse Shopify order

        const order = JSON.parse(req.body.toString("utf8"));

        console.log("========== SHOPIFY ORDER WEBHOOK ==========");
        console.log("Order ID:", order.id);
        console.log("Order Number:", order.name);

        if (!order.id) {
            return res.status(400).json({
                success: false,
                message: "Shopify order ID is missing.",
            });
        }

        // STEP 3: GET DISCOUNT CODES
        // Declare before using anywhere.

        const discountCodes = [
            ...new Set(
                (Array.isArray(order.discount_codes)
                    ? order.discount_codes
                    : []
                )
                    .map((item) =>
                        String(item?.code || "")
                            .trim()
                            .toUpperCase()
                    )
                    .filter(Boolean)
            ),
        ];

        console.log("Shopify Discount Codes:", discountCodes);

        if (discountCodes.length === 0) {
            console.log("No discount codes found on this order.");

            return res.status(200).json({
                success: true,
                message: "Order received. No discount codes found.",
                orderId: String(order.id),
                savedRecords: 0,
            });
        }

        // STEP 4: FIND INFLUENCER ASSIGNMENTS

        const assignments = await findAssignmentsByCodes(discountCodes);

        console.log("Matched Assignments:", assignments.length);

        console.log(
            "Matched Influencers:",
            assignments.map((item) => ({
                influencerId: String(item.influencerId),
                discountCode: item.discountCode,
            }))
        );

        if (assignments.length === 0) {
            console.log("No matching influencer assignments found.");

            return res.status(200).json({
                success: true,
                message: "No matching influencer assignment found.",
                orderId: String(order.id),
                discountCodes,
                savedRecords: 0,
            });
        }

        // STEP 5: PREPARE ORDER DETAILS

        const orderDate = order.created_at
            ? new Date(order.created_at)
            : new Date();

        if (Number.isNaN(orderDate.getTime())) {
            throw new Error("Invalid Shopify order date.");
        }

        const orderValue = Number(order.total_price || 0);

        if (!Number.isFinite(orderValue)) {
            throw new Error("Invalid Shopify order value.");
        }

        const financialStatus = String(
            order.financial_status || "PENDING"
        ).toUpperCase();

        const orderStatus = order.cancelled_at
            ? "Cancelled"
            : financialStatus;

        const fulfillmentStatus = String(
            order.fulfillment_status || "UNFULFILLED"
        ).toUpperCase();

        const currency = String(order.currency || "INR").toUpperCase();

        // STEP 6: GROUP COUPONS BY INFLUENCER

        const influencerCoupons = new Map();

        for (const assignment of assignments) {
            if (!assignment.influencerId || !assignment.discountCode) {
                continue;
            }

            const influencerId = String(assignment.influencerId);

            const code = String(assignment.discountCode)
                .trim()
                .toUpperCase();

            if (!influencerCoupons.has(influencerId)) {
                influencerCoupons.set(influencerId, new Set());
            }

            influencerCoupons.get(influencerId).add(code);
        }

        console.log("Matched Influencer Count:", influencerCoupons.size);

        // STEP 7: SAVE ORDERS IN POSTGRESQL

        let savedCount = 0;

        for (const [influencerId, couponSet] of influencerCoupons) {
            for (const code of couponSet) {
                const result = await upsertInfluencerOrder({
                    influencerId,
                    shopifyOrderId: String(order.id),
                    couponCode: code,
                    orderNumber: String(
                        order.name || order.order_number || ""
                    ),
                    orderDate,
                    orderValue,
                    currency,
                    orderStatus,
                    financialStatus,
                    fulfillmentStatus,
                });

                savedCount++;

                console.log("Influencer Order DB Result:", {
                    influencerId,
                    shopifyOrderId: String(order.id),
                    couponCode: code,
                    inserted: result.inserted,
                    id: result.id,
                });
            }
        }

        // STEP 8: FINAL RESULT

        console.log("Saved Influencer Order Records:", savedCount);
        console.log("==========================================");

        return res.status(200).json({
            success: true,
            message: "Shopify order processed successfully.",
            orderId: String(order.id),
            matchedInfluencers: influencerCoupons.size,
            savedRecords: savedCount,
        });

    } catch (error) {
        console.error("Shopify Order Webhook Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to process Shopify order.",
            error: error.message,
        });
    }
}

function buildDiscountIdCandidates(rawId) {
  const clean = String(rawId || "").trim();
  if (!clean) return [];

  const numericMatch = clean.match(/(\d+)$/);
  const numericId = numericMatch ? numericMatch[1] : clean;

  return [
    ...new Set([
      clean,
      numericId,
      `gid://shopify/DiscountCodeNode/${numericId}`,
      `gid://shopify/DiscountAutomaticNode/${numericId}`,
    ]),
  ];
}

export async function handleDiscountDeleted(req, res) {
  try {
     console.log("========== DISCOUNT DELETE WEBHOOK HIT ==========");
    console.log("Topic:", req.headers["x-shopify-topic"]);
    console.log("Shop:", req.headers["x-shopify-shop-domain"]);
    console.log("Payload:", req.body.toString("utf8"));

    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Invalid webhook body. Expected raw Buffer.",
      });
    }

    const payload = JSON.parse(req.body.toString("utf8"));
    const rawDiscountId =
      payload?.id ??
      payload?.admin_graphql_api_id ??
      payload?.discount_id ??
      "";

    const idCandidates = buildDiscountIdCandidates(rawDiscountId);

    if (idCandidates.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Discount ID missing in webhook payload.",
      });
    }

    const [deletedCouponsCount, deletedAssignmentsCount] = await Promise.all([
      deleteCouponsByDiscountIds(idCandidates),
      deleteAssignmentsByDiscountIds(idCandidates),
    ]);

    return res.status(200).json({
      success: true,
      message: "Discount deleted from database.",
      deletedCouponsCount,
      deletedAssignmentsCount,
    });
  } catch (error) {
    console.error("Shopify Discount Delete Webhook Error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to process discount delete webhook.",
      error: error.message,
    });
  }
}