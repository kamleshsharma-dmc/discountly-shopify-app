
import express from "express";

import {
  createInfluencerCoupon,
  createInfluencerCampaignCoupons,
  getInfluencerCoupons,
  getInfluencerCampaign,
  getAllInfluencerCoupons,
  getAllDiscountAssignments,
  assignInfluencerDiscounts,
} from "../controllers/influencerCouponController.js";

const router = express.Router();

// 1. Static routes first
router.get("/assignments", getAllDiscountAssignments);

// 2. Assign / update discounts
router.put(
  "/influencer/:influencerId/assign",
  assignInfluencerDiscounts
);

// 3. Create one discount rule with a code for each selected influencer
router.post("/campaign", createInfluencerCampaignCoupons);
router.get(
  "/campaign/:shopifyDiscountId",
  getInfluencerCampaign
);

// 4. Create one influencer coupon
router.post("/", createInfluencerCoupon);

// 5. Get all influencer coupons
router.get("/", getAllInfluencerCoupons);

// 6. Dynamic route always last
router.get("/:influencerId", getInfluencerCoupons);

export default router;
