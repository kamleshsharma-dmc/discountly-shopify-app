import express from "express";

import {
  createShopifyDiscount,
  getDiscountFormOptions,
  getDiscountTypes,
} from "../controllers/createDiscountController.js";

const router = express.Router();

// GET: Fetch discount types
router.get("/types", getDiscountTypes);
router.get("/form-options", getDiscountFormOptions);

// POST: Create discount
router.post("/", createShopifyDiscount);

export default router;