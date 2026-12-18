import express from "express";

import { verifyShopifyWebhook } from "../controllers/shopifyWebhookController.js";
import {
    handleOrderWebhook,
    handleDiscountUpdated,
    handleDiscountDeletedV2,
} from "../controllers/campaignWebhookController.js";
import {
    handleAppUninstalled,
    handleCustomersDataRequest,
    handleCustomersRedact,
    handleShopRedact,
} from "../controllers/appWebhookController.js";

const router = express.Router();

// Shopify sends the original raw JSON body.
// HMAC verification must happen before JSON parsing.
// verifyShopifyWebhook req.shop set karta hai aur request ko us shop ke context mein chalata hai.
const raw = express.raw({ type: "application/json" });

// Orders: campaign code + purane assignments dono se influencer attribution (refund/cancel bhi)
router.post("/orders/create", raw, verifyShopifyWebhook, handleOrderWebhook);
router.post("/orders/updated", raw, verifyShopifyWebhook, handleOrderWebhook);
router.post("/orders/cancelled", raw, verifyShopifyWebhook, handleOrderWebhook);
// Shopify admin mein seedha kiye gaye discount changes Discountly mein sync
router.post("/discounts/update", raw, verifyShopifyWebhook, handleDiscountUpdated);
router.post("/discounts/delete", raw, verifyShopifyWebhook, handleDiscountDeletedV2);
router.post("/discount_codes/delete", raw, verifyShopifyWebhook, handleDiscountDeletedV2);

// App lifecycle
router.post("/app/uninstalled", raw, verifyShopifyWebhook, handleAppUninstalled);

// Mandatory compliance (GDPR) webhooks — App Store ke liye zaroori
router.post("/customers/data_request", raw, verifyShopifyWebhook, handleCustomersDataRequest);
router.post("/customers/redact", raw, verifyShopifyWebhook, handleCustomersRedact);
router.post("/shop/redact", raw, verifyShopifyWebhook, handleShopRedact);

export default router;
