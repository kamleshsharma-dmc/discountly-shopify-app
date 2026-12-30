import {
  createDiscountOnShopify,
  getAvailableDiscountTypes,
} from "../models/createDiscountModel.js";
import { fetchCustomersByIds, fetchDiscountFormOptions } from "../services/discountFormOptionsService.js";
import {
  createAutomaticBxgyDiscountService,
  createBxgyDiscountWithCouponsService,
} from "../services/createDiscountService.js";
import { createCoupon } from "../db/repositories/coupons.js";

const allowedTypes = [
  "amount_off_products",
  "buy_x_get_y",
  "amount_off_order",
  "free_shipping",
];

// GET: Fetch discount types
export async function getDiscountTypes(req, res) {
  try {
    const types = await getAvailableDiscountTypes();

    return res.status(200).json({
      success: true,
      total: types.length,
      discountTypes: types,
    });
  } catch (error) {
    console.error("Get Discount Types Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch discount types",
    });
  }
}

export async function getDiscountFormOptions(req, res) {
  const { resource, search = "", after = null, ids } = req.query;

  if (!["products", "customers", "customerSegments"].includes(resource)) {
    return res.status(400).json({
      success: false,
      message: "Unsupported discount form option.",
    });
  }

  if (typeof search !== "string" || search.length > 100) {
    return res.status(400).json({
      success: false,
      message: "Search must be 100 characters or fewer.",
    });
  }

  try {
    if (resource === "customers" && ids !== undefined) {
      const list = String(ids).split(",");
      if (list.length > 100 || list.some((id) => !/^gid:\/\/shopify\/Customer\/\d+$/.test(id))) {
        return res.status(400).json({ success: false, message: "Invalid customer IDs." });
      }
      return res.status(200).json({ success: true, ...(await fetchCustomersByIds(list)) });
    }

    const result = await fetchDiscountFormOptions(
      resource,
      search,
      typeof after === "string" ? after : null
    );

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Get Discount Form Options Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch Shopify options.",
    });
  }
}

// POST: Create discount
export async function createShopifyDiscount(req, res) {
  try {
    const { discountType, input } = req.body;

    if (!discountType || !allowedTypes.includes(discountType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid discount type",
      });
    }

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return res.status(400).json({
        success: false,
        message: "Discount input is required",
      });
    }

    let result;

    if (
      discountType === "buy_x_get_y" &&
      input.discountType === "DiscountCodeBxgy"
    ) {
      result = await createBxgyDiscountWithCouponsService(input);

      const value =
        input.customerGets?.value?.percentage !== undefined
          ? Number(input.customerGets.value.percentage) * 100
          : Number(
              input.customerGets?.value?.discountAmount?.amount
            );

      await Promise.all(
        (result.influencerCoupons || []).map((coupon) =>
          createCoupon({
            influencerId: coupon.influencerId,
            couponCode: coupon.couponCode,
            campaignName: input.title || "",
            discountType: "buy_x_get_y",
            discountValue: value,
            shopifyDiscountId: result.discountId,
            status: "Active",
          })
        )
      );
    } else if (
      discountType === "buy_x_get_y" &&
      input.discountType === "DiscountAutomaticBxgy"
    ) {
      result = await createAutomaticBxgyDiscountService(input);
    } else {
      result = await createDiscountOnShopify(discountType, input);
    }

    return res.status(201).json({
      success: true,
      message: "Discount created successfully",
      discount: result,
    });
  } catch (error) {
    console.error("Create Shopify Discount Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create discount",
    });
  }
}