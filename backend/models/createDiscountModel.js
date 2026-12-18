
import {
  createDiscountService,
} from "../services/createDiscountService.js";

import {
  getShopifyDiscountTypes,
} from "../services/discountTypeService.js";

// GET: Shopify discount types
export async function getAvailableDiscountTypes() {
  try {
    const discountTypes = await getShopifyDiscountTypes();

    return discountTypes;
  } catch (error) {
    console.error("Get Discount Types Model Error:", error.message);
    throw error;
  }
}

// POST: Create Shopify discount
export async function createDiscountOnShopify(discountType, input) {
  try {
    const discount = await createDiscountService(
      discountType,
      input
    );

    return discount;
  } catch (error) {
    console.error("Create Discount Model Error:", error.message);
    throw error;
  }
}
