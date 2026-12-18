
import crypto from "crypto";

import {
  findInfluencerById,
  findInfluencersByIds,
} from "../db/repositories/influencers.js";
import {
  couponCodeExists,
  createCoupon,
  findCouponsByDiscountId,
  findCouponsByInfluencer,
  findExistingCouponCodes,
  listCouponsWithInfluencer,
  updateCampaignCoupons,
} from "../db/repositories/coupons.js";
import {
  findAssignmentConflicts,
  findAssignmentsForInfluencer,
  listAssignmentsWithInfluencer,
  replaceInfluencerAssignments,
} from "../db/repositories/assignments.js";
import { isValidId } from "../db/repositories/helpers.js";
import {
  addDiscountRedeemCodesService,
  createDiscountService,
  getBasicDiscountConfigurationService,
  getDiscountRedeemCodeBulkCreationService,
  updateBasicDiscountService,
   getDiscountCodeUsageService, // new
} from "../services/createDiscountService.js";


// Supported Shopify discount types
const ALLOWED_DISCOUNT_TYPES = [
  "amount_off_products",
  "amount_off_order",
  "buy_x_get_y",
  "free_shipping",
];

// Generate unique coupon code
function generateCouponCode(influencerName) {
  const prefix = influencerName
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 8) || "INFLUENCER";

  const randomCode = crypto
    .randomBytes(4)
    .toString("hex")
    .toUpperCase();

  return `${prefix}${randomCode}`;
}

function firstLetters(value, length) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase()
    .slice(0, length);
}

function normalizeCodePrefix(value) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

function generateCampaignCouponCode(codePrefix, influencerName, discountValue) {
  const prefix = normalizeCodePrefix(codePrefix) || "INFL";
  const influencerPart = firstLetters(influencerName, 3) || "INF";
  const discountPart = String(Number(discountValue))
    .replace(".", "P")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();

  return `${prefix}${influencerPart}${discountPart}`;
}

function getCampaignFormConfig(body) {
  return {
    campaignName: String(body.campaignName || "").trim(),
    codePrefix: normalizeCodePrefix(body.codePrefix),
    discountMethod: body.discountMethod,
    discountValue: Number(body.discountValue),
    startsAt: body.startsAt,
    endsAt: body.endsAt || "",
    appliesTo: body.appliesTo,
    collectionIds: body.collectionIds || [],
    productIds: body.productIds || [],
    selectedCollections: body.selectedCollections || [],
    selectedProducts: body.selectedProducts || [],
    purchaseType: body.purchaseType,
    eligibility: body.eligibility,
    customerSegmentIds: body.customerSegmentIds || [],
    selectedSegments: body.selectedSegments || [],
    customerIds: body.customerIds || [],
    customerIdInput: body.customerIdInput || "",
    preserveEligibility: body.preserveEligibility === true,
    minimumRequirement: body.minimumRequirement,
    minimumRequirementValue: body.minimumRequirementValue ?? "",
    usageLimit: body.usageLimit ?? "",
    limitTotalUses: Boolean(body.limitTotalUses),
    appliesOncePerCustomer: Boolean(body.appliesOncePerCustomer),
    fixedAmountPerItem: Boolean(body.fixedAmountPerItem),
    combinesWith: body.combinesWith || {},
    tags: body.tags || [],
  };
}

function getLegacyCodePrefix(coupon) {
  const influencerName =
    coupon.influencerId?.name || coupon.influencerId?.fullName || "";
  const influencerPart = firstLetters(influencerName, 3) || "INF";
  const discountPart = String(Number(coupon.discountValue))
    .replace(".", "P")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  const suffix = `${influencerPart}${discountPart}`;
  const code = String(coupon.couponCode || "").toUpperCase();

  return code.endsWith(suffix) ? code.slice(0, -suffix.length) : "";
}

function getLegacyCampaignFormConfig(discount, coupon) {
  const items = discount.customerGets?.items;
  const discountValue = discount.customerGets?.value;
  const minimumRequirement = discount.minimumRequirement;
  const appliesTo =
    items?.__typename === "DiscountCollections"
      ? "collections"
      : items?.__typename === "DiscountProducts"
        ? "products"
        : "all";
  const valueType = discountValue?.__typename;
  const minimumType = minimumRequirement?.__typename;
  const usageLimit = discount.usageLimit;

  if (
    items?.collections?.pageInfo?.hasNextPage ||
    items?.products?.pageInfo?.hasNextPage
  ) {
    throw new Error(
      "This campaign has more than 250 eligible items. Reduce its eligibility in Shopify before editing it here."
    );
  }

  return {
    campaignName: discount.title || coupon.campaignName,
    codePrefix: getLegacyCodePrefix(coupon),
    discountMethod: valueType === "DiscountPercentage" ? "percentage" : "fixed",
    discountValue:
      valueType === "DiscountPercentage"
        ? Number(discountValue.percentage) * 100
        : Number(discountValue?.amount?.amount || 0),
    fixedAmountPerItem: Boolean(discountValue?.appliesOnEachItem),
    startsAt: discount.startsAt,
    endsAt: discount.endsAt || "",
    appliesTo,
    collectionIds: (items?.collections?.nodes || []).map((item) => item.id),
    productIds: (items?.products?.nodes || []).map((item) => item.id),
    selectedCollections: (items?.collections?.nodes || []).map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: "",
    })),
    selectedProducts: (items?.products?.nodes || []).map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: "",
      image: item.featuredImage?.url || null,
    })),
    purchaseType:
      discount.customerGets?.appliesOnOneTimePurchase &&
      discount.customerGets?.appliesOnSubscription
        ? "both"
        : discount.customerGets?.appliesOnSubscription
          ? "subscription"
          : "one_time",
    eligibility: "all",
    customerSegmentIds: [],
    selectedSegments: [],
    customerIds: [],
    customerIdInput: "",
    preserveEligibility: true,
    minimumRequirement:
      minimumType === "DiscountMinimumQuantity"
        ? "quantity"
        : minimumType === "DiscountMinimumSubtotal"
          ? "amount"
          : "none",
    minimumRequirementValue:
      minimumType === "DiscountMinimumQuantity"
        ? minimumRequirement.greaterThanOrEqualToQuantity
        : minimumType === "DiscountMinimumSubtotal"
          ? minimumRequirement.greaterThanOrEqualToSubtotal?.amount
          : "",
    usageLimit: usageLimit ?? "",
    limitTotalUses: usageLimit !== null && usageLimit !== undefined,
    appliesOncePerCustomer: discount.appliesOncePerCustomer,
    combinesWith: discount.combinesWith,
    tags: discount.tags || [],
  };
}

function getUpdatedItemsInput(currentItems, requestedItems) {
  if (requestedItems.all) return { all: true };

  const updatedItems = { all: Boolean(requestedItems.all) };
  const previousType = currentItems?.__typename;
  const previousCollections =
    currentItems?.collections?.nodes?.map((item) => item.id) || [];
  const previousProducts =
    currentItems?.products?.nodes?.map((item) => item.id) || [];

  if (previousType === "DiscountCollections") {
    const requestedCollections = requestedItems.collections?.add || [];
    updatedItems.collections = {
      remove: previousCollections.filter(
        (id) => !requestedCollections.includes(id)
      ),
    };
  }
  if (previousType === "DiscountProducts") {
    const requestedProducts =
      requestedItems.products?.productsToAdd || [];
    updatedItems.products = {
      productsToRemove: previousProducts.filter(
        (id) => !requestedProducts.includes(id)
      ),
    };
  }

  if (requestedItems.collections) {
    updatedItems.collections = {
      ...updatedItems.collections,
      add: requestedItems.collections.add,
    };
  }
  if (requestedItems.products) {
    updatedItems.products = {
      ...updatedItems.products,
      productsToAdd: requestedItems.products.productsToAdd,
    };
  }

  return updatedItems;
}

function getUpdatedContextInput(config, previousConfig) {
  if (config.eligibility === "all") return { all: "ALL" };

  const context = {};
  const previousEligibility = previousConfig?.eligibility;
  if (config.eligibility === "segments") {
    const selectedIds = config.customerSegmentIds || [];
    const previousIds =
      previousEligibility === "segments"
        ? previousConfig.customerSegmentIds || []
        : [];
    context.customerSegments = {
      add: selectedIds,
      remove: previousIds.filter((id) => !selectedIds.includes(id)),
    };
    if (previousEligibility === "customers") {
      context.customers = {
        remove: (previousConfig.customerIds || []).map((id) =>
          /^gid:\/\/shopify\/Customer\/\d+$/.test(id)
            ? id
            : `gid://shopify/Customer/${id}`
        ),
      };
    }
    return context;
  }

  const selectedIds = (config.customerIds || []).map((id) =>
    /^gid:\/\/shopify\/Customer\/\d+$/.test(id)
      ? id
      : `gid://shopify/Customer/${id}`
  );
  const previousIds =
    previousEligibility === "customers"
      ? (previousConfig.customerIds || []).map((id) =>
          /^gid:\/\/shopify\/Customer\/\d+$/.test(id)
            ? id
            : `gid://shopify/Customer/${id}`
        )
      : [];
  context.customers = {
    add: selectedIds,
    remove: previousIds.filter((id) => !selectedIds.includes(id)),
  };
  if (previousEligibility === "segments") {
    context.customerSegments = {
      remove: previousConfig.customerSegmentIds || [],
    };
  }
  return context;
}

async function updateInfluencerCampaign({
  res,
  discountId,
  discountInput,
  campaignName,
  discountValue,
  orderedInfluencers,
  generatedCodes,
  existingCouponByInfluencerId,
  campaignConfig,
  previousConfig,
}) {
  let shopifyDiscount;
  try {
    const currentDiscount =
      await getBasicDiscountConfigurationService(discountId);
    if (
      currentDiscount.customerGets?.items?.collections?.pageInfo?.hasNextPage ||
      currentDiscount.customerGets?.items?.products?.pageInfo?.hasNextPage
    ) {
      throw new Error(
        "This campaign has more than 250 eligible items and cannot be safely edited here."
      );
    }

    const updatedDiscountInput = {
      ...discountInput,
      customerGets: {
        ...discountInput.customerGets,
        items: getUpdatedItemsInput(
          currentDiscount.customerGets?.items,
          discountInput.customerGets.items
        ),
      },
    };
    if (campaignConfig.preserveEligibility) {
      delete updatedDiscountInput.context;
    } else {
      updatedDiscountInput.context = getUpdatedContextInput(
        campaignConfig,
        previousConfig
      );
    }

    shopifyDiscount = await updateBasicDiscountService(discountId, {
      ...updatedDiscountInput,
      title: campaignName,
    });
  } catch (error) {
    console.error(`Update Shopify campaign ${discountId}:`, error);
    return res.status(502).json({
      success: false,
      message: error.message || "Unable to update the Shopify campaign.",
    });
  }

  try {
    await updateCampaignCoupons(discountId, {
      campaignName,
      discountValue,
      campaignConfig,
    });
  } catch (error) {
    console.error(`Save updated campaign ${discountId}:`, error);
    return res.status(502).json({
      success: false,
      message: `Shopify campaign settings were updated, but local coupon records could not be synchronized: ${error.message}`,
    });
  }

  const newEntries = orderedInfluencers
    .map((influencer, index) => ({
      influencer,
      code: generatedCodes[index],
    }))
    .filter(
      ({ influencer }) =>
        !existingCouponByInfluencerId.has(
          String(influencer._id).toLowerCase()
        )
    );
  const failures = [];
  const createdCoupons = [];

  if (newEntries.length > 0) {
    let bulkCreationId = "";
    let codeResults;

    try {
      const bulkCreation = await addDiscountRedeemCodesService(
        discountId,
        newEntries.map((entry) => entry.code)
      );
      bulkCreationId = bulkCreation.id;

      let completedCreation;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        completedCreation =
          await getDiscountRedeemCodeBulkCreationService(bulkCreationId);
        if (completedCreation.done) break;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }

      if (!completedCreation?.done) {
        throw new Error(
          `Shopify has not finished adding the additional codes. Bulk operation: ${bulkCreationId}.`
        );
      }

      codeResults = new Map(
        (completedCreation.codes?.nodes || []).map((item) => [
          String(item.code || "").toUpperCase(),
          item,
        ])
      );
    } catch (error) {
      console.error(`Add codes to Shopify campaign ${discountId}:`, error);
      newEntries.forEach(({ influencer }) => {
        failures.push({
          influencerId: String(influencer._id),
          influencerName: influencer.name || influencer.fullName,
          message: bulkCreationId
            ? `${error.message} Bulk operation: ${bulkCreationId}.`
            : error.message || "Shopify could not add this code.",
        });
      });
    }

    if (codeResults) {
      for (const { influencer, code } of newEntries) {
        const codeResult = codeResults.get(code);
        if (!codeResult?.discountRedeemCode || codeResult.errors?.length) {
          failures.push({
            influencerId: String(influencer._id),
            influencerName: influencer.name || influencer.fullName,
            message:
              codeResult?.errors?.map((item) => item.message).join(", ") ||
              "Shopify did not confirm that this code was added.",
          });
          continue;
        }

        try {
          const coupon = await createCoupon({
            influencerId: influencer._id,
            couponCode: code,
            campaignName,
            discountType: "amount_off_products",
            discountValue,
            shopifyDiscountId: discountId,
            campaignConfig,
            status: "Active",
          });
          createdCoupons.push({
            ...coupon,
            influencerName: influencer.name || influencer.fullName,
          });
        } catch (error) {
          console.error(`Save added campaign coupon ${code}:`, error);
          failures.push({
            influencerId: String(influencer._id),
            influencerName: influencer.name || influencer.fullName,
            message: `Shopify added ${code}, but its coupon record could not be saved: ${error.message}`,
          });
        }
      }
    }
  }

  const updatedCoupons = await findCouponsByDiscountId(discountId, {
    withInfluencer: true,
  });

  return res.status(200).json({
    success: failures.length === 0,
    message: failures.length
      ? `Campaign settings were updated; ${failures.length} newly selected influencer code(s) need attention.`
      : `Campaign updated. ${createdCoupons.length} new influencer code(s) added.`,
    shopifyDiscountId: shopifyDiscount.id,
    createdCoupons,
    updatedCoupons,
    failures,
  });
}

async function createCouponForInfluencer({
  influencer,
  campaignName = "",
  codePrefix = "",
  discountType,
  discountValue,
  discountInput,
}) {
  let couponCode;
  const influencerName = influencer.name || influencer.fullName || "";
  if (campaignName) {
    couponCode = generateCampaignCouponCode(
      codePrefix,
      influencerName,
      discountValue
    );
    if (await couponCodeExists(couponCode)) {
      throw new Error(
        `Coupon code ${couponCode} already exists. Change the prefix or discount value.`
      );
    }
  } else {
    let attempts = 0;
    do {
      couponCode = generateCouponCode(influencer.name);
      attempts += 1;
      if (attempts > 5) {
        throw new Error("Unable to generate a unique coupon code.");
      }
    } while (await couponCodeExists(couponCode));
  }

  const shopifyInput = {
    ...discountInput,
    title: campaignName
      ? `${campaignName} - ${influencerName}`
      : `${influencerName} - ${couponCode}`,
    code: couponCode,
  };

  const shopifyDiscount = await createDiscountService(
    discountType,
    shopifyInput
  );

  return createCoupon({
    influencerId: influencer._id,
    couponCode,
    campaignName,
    discountType,
    discountValue,
    shopifyDiscountId: shopifyDiscount.id,
    status: "Active",
  });
}

// Create and assign coupon to influencer
export async function createInfluencerCoupon(req, res) {
  try {
    const {
      influencerId,
      codePrefix,
      discountType,
      discountValue,
      discountInput,
    } = req.body;

    // Validate required fields
    if (
      !influencerId ||
      !discountType ||
      discountValue === undefined ||
      !discountInput
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Influencer ID, discount type, discount value and discount input are required.",
      });
    }

    // Validate influencer ID
    if (!isValidId(influencerId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid influencer ID.",
      });
    }

    // Validate discount type
    if (!ALLOWED_DISCOUNT_TYPES.includes(discountType)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported discount type.",
      });
    }

    // Validate discount value
    if (
      typeof discountValue !== "number" ||
      !Number.isFinite(discountValue) ||
      discountValue <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Discount value must be a valid positive number.",
      });
    }

    if (
      typeof discountInput !== "object" ||
      Array.isArray(discountInput)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid discount input.",
      });
    }

    // Find influencer
    const influencer = await findInfluencerById(influencerId);

    if (!influencer) {
      return res.status(404).json({
        success: false,
        message: "Influencer not found.",
      });
    }

    if (influencer.status !== "Active") {
      return res.status(400).json({
        success: false,
        message: "Cannot assign coupon to an inactive influencer.",
      });
    }

    const coupon = await createCouponForInfluencer({
      influencer,
      campaignName: String(req.body.campaignName || "").trim(),
      codePrefix,
      discountType,
      discountValue,
      discountInput,
    });

    return res.status(201).json({
      success: true,
      message: "Influencer coupon created and assigned successfully.",
      coupon,
    });

  } catch (error) {
    console.error("Create Influencer Coupon Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create influencer coupon.",
    });
  }
}


export async function createInfluencerCampaignCoupons(req, res) {
  try {
    const {
      influencerIds,
      campaignName,
      editDiscountId: requestedEditDiscountId = "",
      codePrefix,
      discountValue,
      discountMethod = "percentage",
      startsAt,
      endsAt,
      appliesTo = "all",
      collectionIds = [],
      productIds = [],
      purchaseType = "one_time",
      eligibility = "all",
      customerSegmentIds = [],
      customerIds = [],
      minimumRequirement = "none",
      minimumRequirementValue,
      usageLimit,
      limitTotalUses = false,
      appliesOncePerCustomer = false,
      fixedAmountPerItem = false,
      combinesWith = {},
      tags = [],
    } = req.body;

    if (
      requestedEditDiscountId &&
      (typeof requestedEditDiscountId !== "string" ||
        !/^gid:\/\/shopify\/DiscountCodeNode\/\d+$/.test(
          requestedEditDiscountId.trim()
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid Shopify campaign ID.",
      });
    }

    const editDiscountId =
      typeof requestedEditDiscountId === "string"
        ? requestedEditDiscountId.trim()
        : "";
    const normalizedCampaignName = String(campaignName || "").trim();
    const normalizedCodePrefix = normalizeCodePrefix(codePrefix);
    const value = Number(discountValue);
    const uniqueInfluencerIds = Array.isArray(influencerIds)
      ? [...new Set(influencerIds.map((id) => String(id).trim().toLowerCase()))]
      : [];
    const existingCampaignCoupons = editDiscountId
      ? await findCouponsByDiscountId(editDiscountId)
      : [];
    const existingCouponByInfluencerId = new Map(
      existingCampaignCoupons.map((coupon) => [
        String(coupon.influencerId).toLowerCase(),
        coupon,
      ])
    );

    if (editDiscountId && existingCampaignCoupons.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Campaign not found or no longer available.",
      });
    }

    if (
      editDiscountId &&
      [...existingCouponByInfluencerId.keys()].some(
        (id) => !uniqueInfluencerIds.includes(id)
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Existing influencer codes cannot be removed individually. Keep the current influencers selected and add new ones as needed.",
      });
    }

    if (!normalizedCampaignName || normalizedCampaignName.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Campaign name is required and must be 100 characters or fewer.",
      });
    }

    if (!normalizedCodePrefix || normalizedCodePrefix.length > 20) {
      return res.status(400).json({
        success: false,
        message: "Coupon code prefix is required and must be 20 characters or fewer.",
      });
    }

    if (uniqueInfluencerIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Select at least one active influencer.",
      });
    }

    if (uniqueInfluencerIds.some((id) => !isValidId(id))) {
      return res.status(400).json({
        success: false,
        message: "One or more influencer IDs are invalid.",
      });
    }

    if (
      !Number.isFinite(value) ||
      value <= 0 ||
      (discountMethod === "percentage" && value > 100) ||
      !["percentage", "fixed"].includes(discountMethod)
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid discount value and type.",
      });
    }

    const startDate = new Date(startsAt);
    const endDate = endsAt ? new Date(endsAt) : null;
    if (
      !startsAt ||
      Number.isNaN(startDate.getTime()) ||
      (endsAt && (
        !endDate ||
        Number.isNaN(endDate.getTime()) ||
        endDate <= startDate
      ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter valid discount start and end dates.",
      });
    }

    const influencers = await findInfluencersByIds(uniqueInfluencerIds);

    if (influencers.length !== uniqueInfluencerIds.length) {
      return res.status(404).json({
        success: false,
        message: "One or more selected influencers could not be found.",
      });
    }

    const influencerById = new Map(
      influencers.map((influencer) => [
        String(influencer._id).toLowerCase(),
        influencer,
      ])
    );
    const orderedInfluencers = uniqueInfluencerIds.map((id) =>
      influencerById.get(id)
    );
    const inactiveInfluencers = orderedInfluencers.filter(
      (influencer) =>
        influencer.status !== "Active" &&
        !existingCouponByInfluencerId.has(String(influencer._id).toLowerCase())
    );

    if (inactiveInfluencers.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Only active influencers can receive campaign coupons.",
        inactiveInfluencers: inactiveInfluencers.map((item) => item.name),
      });
    }

    const generatedCodes = orderedInfluencers.map((influencer) => {
      const existingCoupon = existingCouponByInfluencerId.get(
        String(influencer._id).toLowerCase()
      );
      return existingCoupon
        ? existingCoupon.couponCode
        : generateCampaignCouponCode(
            normalizedCodePrefix,
            influencer.name || influencer.fullName || "",
            value
          );
    });
    if (new Set(generatedCodes).size !== generatedCodes.length) {
      return res.status(409).json({
        success: false,
        message: "Selected influencers produce duplicate coupon codes. Their first three name letters must be different.",
      });
    }

    const newCodes = orderedInfluencers
      .map((influencer, index) =>
        existingCouponByInfluencerId.has(String(influencer._id).toLowerCase())
          ? null
          : generatedCodes[index]
      )
      .filter(Boolean);
    const existingCodes = newCodes.length
      ? await findExistingCouponCodes(newCodes, {
          excludeDiscountId: editDiscountId || undefined,
        })
      : [];
    if (existingCodes.length > 0) {
      return res.status(409).json({
        success: false,
        message: `Coupon code ${existingCodes[0].couponCode} already exists. Change the prefix or discount value.`,
      });
    }

    if (uniqueInfluencerIds.length > 251) {
      return res.status(400).json({
        success: false,
        message: "A Shopify discount rule can contain at most 251 influencer codes in one request.",
      });
    }

    const normalizeIds = (ids) =>
      Array.isArray(ids) &&
      ids.every((id) => typeof id === "string" && id.trim())
        ? [...new Set(ids.map((id) => id.trim()))]
        : null;
    const selectedCollectionIds = normalizeIds(collectionIds);
    const selectedProductIds = normalizeIds(productIds);
    const selectedSegmentIds = normalizeIds(customerSegmentIds);
    const selectedCustomerIds = normalizeIds(customerIds);
    const selectedCustomerGids = selectedCustomerIds?.map((id) => {
      if (/^gid:\/\/shopify\/Customer\/\d+$/.test(id)) return id;
      if (/^\d+$/.test(id)) return `gid://shopify/Customer/${id}`;
      return null;
    });

    if (
      !["all", "collections", "products"].includes(appliesTo) ||
      selectedCollectionIds === null ||
      selectedProductIds === null ||
      (appliesTo === "collections" && selectedCollectionIds.length === 0) ||
      (appliesTo === "products" && selectedProductIds.length === 0)
    ) {
      return res.status(400).json({
        success: false,
        message: "Choose valid products or collections for this discount.",
      });
    }

    if (
      !["one_time", "subscription", "both"].includes(purchaseType) ||
      !["all", "segments", "customers"].includes(eligibility) ||
      selectedSegmentIds === null ||
      selectedCustomerIds === null ||
      (eligibility === "segments" && selectedSegmentIds.length === 0) ||
      (eligibility === "customers" &&
        (selectedCustomerIds.length === 0 ||
          selectedCustomerGids.some((id) => !id)))
    ) {
      return res.status(400).json({
        success: false,
        message: "Choose valid purchase and customer eligibility options.",
      });
    }

    if (
      !["none", "amount", "quantity"].includes(minimumRequirement) ||
      (minimumRequirement === "amount" &&
        (!Number.isFinite(Number(minimumRequirementValue)) ||
          Number(minimumRequirementValue) <= 0)) ||
      (minimumRequirement === "quantity" &&
        (!Number.isSafeInteger(Number(minimumRequirementValue)) ||
          Number(minimumRequirementValue) < 1))
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid minimum purchase requirement.",
      });
    }

    const normalizedUsageLimit =
      !limitTotalUses ||
      usageLimit === null ||
      usageLimit === undefined ||
      usageLimit === ""
        ? null
        : Number(usageLimit);

    if (
      normalizedUsageLimit !== null &&
      (!Number.isInteger(normalizedUsageLimit) ||
        normalizedUsageLimit < 1 ||
        normalizedUsageLimit > 2147483647)
    ) {
      return res.status(400).json({
        success: false,
        message: "Usage limit must be a positive whole number.",
      });
    }

    if (
      typeof limitTotalUses !== "boolean" ||
      typeof appliesOncePerCustomer !== "boolean" ||
      typeof fixedAmountPerItem !== "boolean" ||
      typeof combinesWith?.productDiscounts !== "boolean" ||
      typeof combinesWith?.orderDiscounts !== "boolean" ||
      typeof combinesWith?.shippingDiscounts !== "boolean" ||
      !Array.isArray(tags) ||
      tags.length > 250 ||
      tags.some(
        (tag) =>
          typeof tag !== "string" ||
          !tag.trim() ||
          tag.trim().length > 255
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Review usage options, discount combinations and tags.",
      });
    }

    const customerGetsItems =
      appliesTo === "collections"
        ? { collections: { add: selectedCollectionIds } }
        : appliesTo === "products"
          ? { products: { productsToAdd: selectedProductIds } }
          : { all: true };

    const discountContext =
      eligibility === "segments"
        ? { customerSegments: { add: selectedSegmentIds } }
        : eligibility === "customers"
          ? { customers: { add: selectedCustomerGids } }
          : { all: "ALL" };

    const minimumRequirementInput =
      minimumRequirement === "amount"
        ? {
            subtotal: {
              greaterThanOrEqualToSubtotal: String(minimumRequirementValue),
            },
          }
        : minimumRequirement === "quantity"
          ? {
              quantity: {
                greaterThanOrEqualToQuantity: Number(minimumRequirementValue),
              },
            }
          : null;

    const discountInput = {
      startsAt: startDate.toISOString(),
      endsAt: endDate ? endDate.toISOString() : null,
      usageLimit: normalizedUsageLimit,
      appliesOncePerCustomer,
      ...(!(editDiscountId && req.body.preserveEligibility === true) && {
        context: discountContext,
      }),
      minimumRequirement: minimumRequirementInput,
      tags: [...new Set(tags.map((tag) => tag.trim()))],
      customerGets: {
        value:
          discountMethod === "percentage"
            ? { percentage: value / 100 }
            : {
                discountAmount: {
                  amount: String(value),
                  appliesOnEachItem: fixedAmountPerItem,
                },
              },
        items: customerGetsItems,
        appliesOnOneTimePurchase: purchaseType !== "subscription",
        appliesOnSubscription: purchaseType !== "one_time",
      },
      combinesWith: {
        productDiscounts: combinesWith.productDiscounts,
        orderDiscounts: combinesWith.orderDiscounts,
        shippingDiscounts: combinesWith.shippingDiscounts,
      },
    };
    if (editDiscountId) {
      discountInput.minimumRequirement = {
        subtotal: {
          greaterThanOrEqualToSubtotal:
            minimumRequirement === "amount"
              ? String(minimumRequirementValue)
              : null,
        },
        quantity: {
          greaterThanOrEqualToQuantity:
            minimumRequirement === "quantity"
              ? Number(minimumRequirementValue)
              : null,
        },
      };
    }

    const campaignConfig = getCampaignFormConfig(req.body);
    if (editDiscountId) {
      return updateInfluencerCampaign({
        res,
        discountId: editDiscountId,
        discountInput,
        campaignName: normalizedCampaignName,
        discountValue: value,
        orderedInfluencers,
        generatedCodes,
        existingCouponByInfluencerId,
        campaignConfig,
        previousConfig: existingCampaignCoupons[0]?.campaignConfig,
      });
    }

    const results = [];
    let shopifyDiscount;

    try {
      shopifyDiscount = await createDiscountService("amount_off_products", {
        ...discountInput,
        title: normalizedCampaignName,
        code: generatedCodes[0],
      });

      const firstInfluencer = orderedInfluencers[0];
      const firstCoupon = await createCoupon({
        influencerId: firstInfluencer._id,
        couponCode: generatedCodes[0],
        campaignName: normalizedCampaignName,
        discountType: "amount_off_products",
        discountValue: value,
        shopifyDiscountId: shopifyDiscount.id,
        campaignConfig,
        status: "Active",
      });
      results.push({
        influencerId: String(firstInfluencer._id),
        influencerName: firstInfluencer.name || firstInfluencer.fullName,
        success: true,
        coupon: firstCoupon,
      });
    } catch (error) {
      console.error("Create campaign discount rule error:", error);
      return res.status(502).json({
        success: false,
        message: shopifyDiscount
          ? `Shopify discount ${shopifyDiscount.id} was created, but its first coupon could not be saved: ${error.message}`
          : error.message || "Unable to create the Shopify discount rule.",
        createdCoupons: [],
        failures: orderedInfluencers.map((influencer) => ({
          influencerId: String(influencer._id),
          influencerName: influencer.name || influencer.fullName,
          message: error.message || "Unable to create the Shopify discount rule.",
        })),
      });
    }

    const failures = [];
    if (generatedCodes.length > 1) {
      let bulkCreationId = "";
      let codeResults;
      try {
        const bulkCreation = await addDiscountRedeemCodesService(
          shopifyDiscount.id,
          generatedCodes.slice(1)
        );
        bulkCreationId = bulkCreation.id;

        let completedCreation;
        for (let attempt = 0; attempt < 30; attempt += 1) {
          completedCreation =
            await getDiscountRedeemCodeBulkCreationService(bulkCreationId);
          if (completedCreation.done) break;
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }

        if (!completedCreation?.done) {
          throw new Error(
            `Shopify has not finished adding the additional codes. Bulk operation: ${bulkCreationId}.`
          );
        }

        codeResults = new Map(
          (completedCreation.codes?.nodes || []).map((item) => [
            String(item.code || "").toUpperCase(),
            item,
          ])
        );
      } catch (error) {
        console.error(
          `Add campaign codes to Shopify discount ${shopifyDiscount.id}:`,
          error
        );
        for (let index = 1; index < generatedCodes.length; index += 1) {
          const influencer = orderedInfluencers[index];
          failures.push({
            influencerId: String(influencer._id),
            influencerName: influencer.name || influencer.fullName,
            message: bulkCreationId
              ? `${error.message} Bulk operation: ${bulkCreationId}.`
              : error.message || "Shopify could not add this code.",
          });
        }
      }

      if (codeResults) {
        for (let index = 1; index < generatedCodes.length; index += 1) {
          const influencer = orderedInfluencers[index];
          const code = generatedCodes[index];
          const codeResult = codeResults.get(code);
          if (!codeResult?.discountRedeemCode || codeResult.errors?.length) {
            failures.push({
              influencerId: String(influencer._id),
              influencerName: influencer.name || influencer.fullName,
              message:
                codeResult?.errors?.map((item) => item.message).join(", ") ||
                "Shopify did not confirm that this code was added.",
            });
            continue;
          }

          try {
            const coupon = await createCoupon({
              influencerId: influencer._id,
              couponCode: code,
              campaignName: normalizedCampaignName,
              discountType: "amount_off_products",
              discountValue: value,
              shopifyDiscountId: shopifyDiscount.id,
              campaignConfig,
              status: "Active",
            });
            results.push({
              influencerId: String(influencer._id),
              influencerName: influencer.name || influencer.fullName,
              success: true,
              coupon,
            });
          } catch (error) {
            console.error(
              `Save campaign coupon ${code} for influencer ${influencer._id}:`,
              error
            );
            failures.push({
              influencerId: String(influencer._id),
              influencerName: influencer.name || influencer.fullName,
              message: `Shopify added ${code}, but its coupon record could not be saved: ${error.message}`,
            });
          }
        }
      }
    }

    const createdCoupons = results.map((result) => ({
      ...result.coupon,
      influencerName: result.influencerName,
    }));

    return res.status(200).json({
      success: failures.length === 0,
      message: failures.length
        ? `${createdCoupons.length} coupon(s) were added to one Shopify discount rule; ${failures.length} code(s) need attention.`
        : `${createdCoupons.length} unique coupon(s) were added to one Shopify discount rule.`,
      totalSelected: orderedInfluencers.length,
      shopifyDiscountId: shopifyDiscount.id,
      createdCoupons,
      failures,
    });
  } catch (error) {
    console.error("Create influencer campaign coupons error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create campaign coupons.",
    });
  }
}

export async function getInfluencerCampaign(req, res) {
  try {
    const shopifyDiscountId = String(req.params.shopifyDiscountId || "").trim();
    const coupons = await findCouponsByDiscountId(shopifyDiscountId, {
      withInfluencer: true,
      order: "ASC",
    });

    if (coupons.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Campaign not found.",
      });
    }

    let config = coupons.find((coupon) => coupon.campaignConfig)?.campaignConfig;
    if (!config) {
      const discount = await getBasicDiscountConfigurationService(
        shopifyDiscountId
      );
      config = getLegacyCampaignFormConfig(discount, coupons[0]);
    }

    return res.status(200).json({
      success: true,
      campaign: {
        id: shopifyDiscountId,
        config,
        coupons,
      },
    });
  } catch (error) {
    console.error("Get influencer campaign for edit error:", error);
    return res.status(502).json({
      success: false,
      message: error.message || "Unable to load campaign settings.",
    });
  }
}

// Get all coupons assigned to one influencer
// export async function getInfluencerCoupons(req, res) {
//   try {
//     const { influencerId } = req.params;

//     if (!isValidId(influencerId)) {
//       return res.status(400).json({
//         success: false,
//         message: "Invalid influencer ID.",
//       });
//     }

//     const influencer = await Influencer.findById(influencerId);

//     if (!influencer) {
//       return res.status(404).json({
//         success: false,
//         message: "Influencer not found.",
//       });
//     }

//     const coupons = await InfluencerCoupon.find({
//       influencerId,
//     }).sort({ createdAt: -1 });

//     return res.status(200).json({
//       success: true,
//       influencer: {
//         id: influencer._id,
//         name: influencer.name,
//         email: influencer.email,
//       },
//       total: coupons.length,
//       coupons,
//     });

//   } catch (error) {
//     console.error("Get Influencer Coupons Error:", error);

//     return res.status(500).json({
//       success: false,
//       message: error.message || "Failed to fetch influencer coupons.",
//     });
//   }
// }


export async function getInfluencerCoupons(req, res) {
    try {
        const { influencerId } = req.params;

        if (!isValidId(influencerId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid influencer ID.",
            });
        }

        const influencer = await findInfluencerById(influencerId);

        if (!influencer) {
            return res.status(404).json({
                success: false,
                message: "Influencer not found.",
            });
        }

        const coupons = await findCouponsByInfluencer(influencerId);

        const discountIds = [
            ...new Set(
                coupons
                    .map((coupon) => coupon.shopifyDiscountId)
                    .filter(Boolean)
            ),
        ];

        const usageByCode = new Map();

        await Promise.all(
            discountIds.map(async (discountId) => {
                try {
                    const usage = await getDiscountCodeUsageService(discountId);

                    usage.codes.forEach((item) => {
                        usageByCode.set(
                            String(item.code || "").toUpperCase(),
                            item.usedCount
                        );
                    });
                } catch (error) {
                    console.error(
                        `Usage fetch failed for ${discountId}:`,
                        error.message
                    );
                }
            })
        );

        const couponsWithUsage = coupons.map((coupon) => ({
            ...coupon,
            usedCount:
                usageByCode.get(
                    String(coupon.couponCode || "").toUpperCase()
                ) ?? 0,
        }));

        return res.status(200).json({
            success: true,
            influencer: {
                id: influencer._id,
                name: influencer.name,
                email: influencer.email,
            },
            total: coupons.length,
            coupons: couponsWithUsage,
        });

    } catch (error) {
        console.error("Get Influencer Coupons Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch influencer coupons.",
        });
    }
}


// Get all influencer coupons
// Get all influencer coupons
export async function getAllInfluencerCoupons(req, res) {
  try {
    const coupons = await listCouponsWithInfluencer();

    // Ek campaign = ek Shopify discount, to har discount ke liye ek call
    const discountIds = [
      ...new Set(coupons.map((c) => c.shopifyDiscountId).filter(Boolean)),
    ];

    const usageByCode = new Map();
    await Promise.all(
      discountIds.map(async (discountId) => {
        try {
          const usage = await getDiscountCodeUsageService(discountId);
          usage.codes.forEach((item) =>
            usageByCode.set(item.code, item.usedCount)
          );
        } catch (error) {
          console.error(`Usage fetch failed for ${discountId}:`, error.message);
        }
      })
    );

    const couponsWithUsage = coupons.map((coupon) => ({
      ...coupon,
      usedCount:
        usageByCode.get(String(coupon.couponCode || "").toUpperCase()) ?? 0,
    }));

    return res.status(200).json({
      success: true,
      total: coupons.length,
      coupons: couponsWithUsage,
    });
  } catch (error) {
    console.error("Get All Influencer Coupons Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch coupons.",
    });
  }
}

// GET ALL DISCOUNT ASSIGNMENTS
export async function getAllDiscountAssignments(req, res) {
    try {
        const assignments = await listAssignmentsWithInfluencer();

        return res.status(200).json({
            success: true,
            assignments,
        });

    } catch (error) {
        console.error("Get Discount Assignments Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch discount assignments.",
        });
    }
}


// ASSIGN / UPDATE DISCOUNTS

export async function assignInfluencerDiscounts(req, res) {
        // console.log("GET ALL DISCOUNT ASSIGNMENTS API CALLED");
    try {
        // 1. GET INFLUENCER ID
        const influencerId = String(
            req.params.influencerId || ""
        ).trim();

        const { discounts } = req.body;

        console.log("Received Influencer ID:", influencerId);
        console.log("Received Discounts:", discounts);

        // 2. VALIDATE INFLUENCER ID
        if (!isValidId(influencerId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid influencer ID.",
                receivedId: influencerId,
            });
        }

        // 3. VALIDATE DISCOUNTS
        if (!Array.isArray(discounts)) {
            return res.status(400).json({
                success: false,
                message: "Discounts must be an array.",
            });
        }

        // 4. CHECK INFLUENCER EXISTS
        const influencer = await findInfluencerById(influencerId);

        if (!influencer) {
            return res.status(404).json({
                success: false,
                message: "Influencer not found.",
            });
        }

        // 5. CHECK INFLUENCER STATUS
        if (influencer.status !== "Active") {
            return res.status(400).json({
                success: false,
                message: "Cannot assign discounts to an inactive influencer.",
            });
        }

        // 6. VALIDATE AND NORMALIZE DISCOUNTS
        const selectedDiscounts = discounts.map((discount) => ({
            shopifyDiscountId: String(
                discount?.id || ""
            ).trim(),

            discountCode: String(
                discount?.code || ""
            ).trim().toUpperCase(),
        }));

        // 7. CHECK REQUIRED FIELDS
        const invalidDiscount = selectedDiscounts.some(
            (item) =>
                !item.shopifyDiscountId ||
                !item.discountCode
        );

        if (invalidDiscount) {
            return res.status(400).json({
                success: false,
                message: "Every discount must have an ID and discount code.",
            });
        }

        // 8. REMOVE DUPLICATE DISCOUNT IDs
        const uniqueDiscounts = [
            ...new Map(
                selectedDiscounts.map((item) => [
                    item.shopifyDiscountId,
                    item,
                ])
            ).values(),
        ];

        const selectedIds = uniqueDiscounts.map(
            (item) => item.shopifyDiscountId
        );

        // 9. CHECK DISCOUNTS ASSIGNED TO OTHER INFLUENCERS
        if (selectedIds.length > 0) {
            const conflicts = await findAssignmentConflicts(
                selectedIds,
                influencerId
            );

            if (conflicts.length > 0) {
                return res.status(409).json({
                    success: false,
                    message: "Some discounts are already assigned to another influencer.",

                    conflicts: conflicts.map((item) => ({
                        discountCode: item.discountCode,
                        influencerName:
                            item.influencerId?.name || "Another influencer",
                    })),
                });
            }
        }

        // 10 + 11. UNCHECKED HATAO, SELECTED ADD/UPDATE (ek transaction mein)
        await replaceInfluencerAssignments(influencerId, uniqueDiscounts);

        // 12. GET UPDATED ASSIGNMENTS
        const assignments = await findAssignmentsForInfluencer(influencerId);

        // 13. SUCCESS RESPONSE
        return res.status(200).json({
            success: true,
            message: "Influencer discounts updated successfully.",
            total: assignments.length,
            assignments,
        });

    } catch (error) {
        console.error(
            "Assign Influencer Discounts Error:",
            error
        );

        // DUPLICATE KEY ERROR
        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "This Shopify discount is already assigned to another influencer.",
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message || "Failed to assign discounts.",
        });
    }
}

