
import express from "express";
import {
  getDiscountOrderProducts,
  getDiscountOrders,
  getDiscountAnalytics,
} from "../controllers/analyticsController.js";

const router = express.Router();

router.get("/orders", getDiscountOrders);
router.get("/orders/:orderId/products", getDiscountOrderProducts);
router.get("/discounts", getDiscountAnalytics);

export default router;
