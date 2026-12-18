import { getShopifyContext } from "../lib/shopifyClient.js";
/* ========================================
   SHOPIFY DISCOUNT MUTATIONS
======================================== */

const discountMutations = {
  amount_off_products: `
    mutation CreateDiscount($discount: DiscountCodeBasicInput!) {
      discountCodeBasicCreate(basicCodeDiscount: $discount) {
        codeDiscountNode {
          id
        }
        userErrors {
          field
          message
        }
      }
    }
  `,

  amount_off_order: `
    mutation CreateDiscount($discount: DiscountCodeBasicInput!) {
      discountCodeBasicCreate(basicCodeDiscount: $discount) {
        codeDiscountNode {
          id
        }
        userErrors {
          field
          message
        }
      }
    }
  `,

  buy_x_get_y: `
    mutation CreateDiscount($discount: DiscountCodeBxgyInput!) {
      discountCodeBxgyCreate(bxgyCodeDiscount: $discount) {
        codeDiscountNode {
          id
        }
        userErrors {
          field
          message
        }
      }
    }
  `,

  automatic_buy_x_get_y: `
    mutation CreateDiscount($automaticBxgyDiscount: DiscountAutomaticBxgyInput!) {
      discountAutomaticBxgyCreate(automaticBxgyDiscount: $automaticBxgyDiscount) {
        automaticDiscountNode {
          id
        }
        userErrors {
          field
          message
        }
      }
    }
  `,

  free_shipping: `
    mutation CreateDiscount($discount: DiscountCodeFreeShippingInput!) {
      discountCodeFreeShippingCreate(freeShippingCodeDiscount: $discount) {
        codeDiscountNode {
          id
        }
        userErrors {
          field
          message
        }
      }
    }
  `,
};

/* ========================================
   SHOPIFY GRAPHQL REQUEST
======================================== */

async function shopifyGraphqlRequest(query, variables = {}) {
  const { endpoint: SHOPIFY_ENDPOINT, accessToken: SHOPIFY_ACCESS_TOKEN } =
    await getShopifyContext();

  const response = await fetch(
    SHOPIFY_ENDPOINT,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": SHOPIFY_ACCESS_TOKEN,
      },
      body: JSON.stringify({
        query,
        variables,
      }),
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.errors?.[0]?.message ||
      "Shopify API request failed"
    );
  }

  if (result.errors?.length) {
    throw new Error(
      result.errors.map((error) => error.message).join(", ")
    );
  }

  return result.data;
}

/* ========================================
   CREATE DISCOUNT SERVICE
======================================== */

export async function createDiscountService(discountType, input) {
  const mutation = discountMutations[discountType];

  if (!mutation) {
    throw new Error("Unsupported discount type");
  }

  const variables =
    discountType === "automatic_buy_x_get_y"
      ? { automaticBxgyDiscount: input }
      : { discount: input };

  const data = await shopifyGraphqlRequest(mutation, variables);

  const mutationResult = Object.values(data || {})[0];

  if (mutationResult?.userErrors?.length) {
    throw new Error(
      mutationResult.userErrors
        .map((error) => error.message)
        .join(", ")
    );
  }

  const discountNode =
    mutationResult?.codeDiscountNode ||
    mutationResult?.automaticDiscountNode;

  if (!discountNode?.id) {
    throw new Error("Shopify did not return a discount ID");
  }

  return {
    id: discountNode.id,
    discountType,
  };
}

/* ========================================
   UPDATE BASIC DISCOUNT SERVICE
======================================== */

export async function updateBasicDiscountService(discountId, input) {
  const mutation = `
    mutation UpdateBasicDiscount(
      $id: ID!,
      $basicCodeDiscount: DiscountCodeBasicInput!
    ) {
      discountCodeBasicUpdate(
        id: $id,
        basicCodeDiscount: $basicCodeDiscount
      ) {
        codeDiscountNode {
          id
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const data = await shopifyGraphqlRequest(mutation, {
    id: discountId,
    basicCodeDiscount: input,
  });

  const result = data?.discountCodeBasicUpdate;

  if (result?.userErrors?.length) {
    throw new Error(
      result.userErrors
        .map((error) => error.message)
        .join(", ")
    );
  }

  if (!result?.codeDiscountNode?.id) {
    throw new Error("Shopify did not return the updated discount.");
  }

  return {
    id: result.codeDiscountNode.id,
  };
}

/* ========================================
   GET BASIC DISCOUNT CONFIGURATION
======================================== */

export async function getBasicDiscountConfigurationService(discountId) {
  const query = `
    query GetBasicDiscountConfiguration($id: ID!) {
      discountNode(id: $id) {
        id
        discount {
          __typename

          ... on DiscountCodeBasic {
            title
            startsAt
            endsAt
            usageLimit
            appliesOncePerCustomer
            tags

            combinesWith {
              productDiscounts
              orderDiscounts
              shippingDiscounts
            }

            minimumRequirement {
              __typename

              ... on DiscountMinimumQuantity {
                greaterThanOrEqualToQuantity
              }

              ... on DiscountMinimumSubtotal {
                greaterThanOrEqualToSubtotal {
                  amount
                }
              }
            }

            customerGets {
              appliesOnOneTimePurchase
              appliesOnSubscription

              value {
                __typename

                ... on DiscountPercentage {
                  percentage
                }

                ... on DiscountAmount {
                  amount {
                    amount
                  }
                  appliesOnEachItem
                }
              }

              items {
                __typename

                ... on AllDiscountItems {
                  allItems
                }

                ... on DiscountCollections {
                  collections(first: 250) {
                    nodes {
                      id
                      title
                    }
                    pageInfo {
                      hasNextPage
                    }
                  }
                }

                ... on DiscountProducts {
                  products(first: 250) {
                    nodes {
                      id
                      title
                      featuredImage {
                        url
                      }
                    }
                    pageInfo {
                      hasNextPage
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  `;

  const data = await shopifyGraphqlRequest(query, {
    id: discountId,
  });

  const discountNode = data?.discountNode;
  const discount = discountNode?.discount;

  if (
    !discountNode ||
    !discount ||
    discount.__typename !== "DiscountCodeBasic"
  ) {
    throw new Error(
      "Shopify could not find this basic discount campaign."
    );
  }

  return discount;
}

/* ========================================
   ADD DISCOUNT REDEEM CODES
======================================== */

export async function addDiscountRedeemCodesService(discountId, codes) {
  if (!Array.isArray(codes) || codes.length === 0) {
    throw new Error("At least one redeem code is required.");
  }

  if (codes.length > 250) {
    throw new Error(
      "Maximum 250 redeem codes are supported per bulk request."
    );
  }

  const normalizedCodes = codes.map((code) =>
    String(code || "").trim().toUpperCase()
  );

  if (normalizedCodes.some((code) => !code)) {
    throw new Error("Invalid redeem code found.");
  }

  if (new Set(normalizedCodes).size !== normalizedCodes.length) {
    throw new Error("Duplicate redeem codes found.");
  }

  const mutation = `
    mutation AddDiscountRedeemCodes(
      $discountId: ID!,
      $codes: [DiscountRedeemCodeInput!]!
    ) {
      discountRedeemCodeBulkAdd(
        discountId: $discountId,
        codes: $codes
      ) {
        bulkCreation {
          id
          done
          codesCount
          importedCount
          failedCount
        }

        userErrors {
          field
          message
        }
      }
    }
  `;

  const data = await shopifyGraphqlRequest(mutation, {
    discountId,
    codes: normalizedCodes.map((code) => ({ code })),
  });

  const result = data?.discountRedeemCodeBulkAdd;

  if (result?.userErrors?.length) {
    throw new Error(
      result.userErrors
        .map((error) => error.message)
        .join(", ")
    );
  }

  if (!result?.bulkCreation?.id) {
    throw new Error(
      "Shopify did not return a bulk code creation ID."
    );
  }

  return result.bulkCreation;
}

/* ========================================
   GET BULK CODE CREATION STATUS
======================================== */

export async function getDiscountRedeemCodeBulkCreationService(
  bulkCreationId
) {
  const query = `
    query GetDiscountRedeemCodeBulkCreation($id: ID!) {
      discountRedeemCodeBulkCreation(id: $id) {
        id
        done
        codesCount
        importedCount
        failedCount

        codes(first: 250) {
          nodes {
            code

            discountRedeemCode {
              id
              code
            }

            errors {
              message
            }
          }
        }
      }
    }
  `;

  const data = await shopifyGraphqlRequest(query, {
    id: bulkCreationId,
  });

  const creation = data?.discountRedeemCodeBulkCreation;

  if (!creation) {
    throw new Error(
      "Shopify could not find the bulk code creation operation."
    );
  }

  return creation;
}

/* ========================================
   GET DISCOUNT CODE USAGE
   BASIC + BXGY
======================================== */

export async function getDiscountCodeUsageService(discountId) {
  const query = `
    query GetDiscountCodeUsage($id: ID!) {
      codeDiscountNode(id: $id) {
        id

        codeDiscount {
          __typename

          ... on DiscountCodeBasic {
            asyncUsageCount

            codes(first: 250) {
              nodes {
                code
                asyncUsageCount
              }
            }
          }

          ... on DiscountCodeBxgy {
            asyncUsageCount

            codes(first: 250) {
              nodes {
                code
                asyncUsageCount
              }
            }
          }
        }
      }
    }
  `;

  const data = await shopifyGraphqlRequest(query, {
    id: discountId,
  });

  const discount = data?.codeDiscountNode?.codeDiscount;

  if (!discount) {
    return {
      total: 0,
      codes: [],
    };
  }

  const supportedTypes = [
    "DiscountCodeBasic",
    "DiscountCodeBxgy",
  ];

  if (!supportedTypes.includes(discount.__typename)) {
    return {
      total: 0,
      codes: [],
    };
  }

  return {
    total: discount.asyncUsageCount ?? 0,

    codes: (discount.codes?.nodes || []).map((item) => ({
      code: String(item.code || "").toUpperCase(),
      usedCount: item.asyncUsageCount ?? 0,
    })),
  };
}

/* ========================================
   BXGY HELPER: BUILD SHOPIFY ITEMS
======================================== */

function buildBxgyItems(itemsSource, items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error(
      "Please select at least one product or collection."
    );
  }

  const ids = items
    .map((item) =>
      typeof item === "string" ? item : item?.id
    )
    .filter(Boolean);

  if (!ids.length) {
    throw new Error("Invalid product or collection selection.");
  }

  if (itemsSource === "collections") {
    return {
      collections: {
        add: ids,
      },
    };
  }

  if (itemsSource === "products") {
    return {
      products: {
        productsToAdd: ids,
      },
    };
  }

  throw new Error("Invalid BXGY item selection type.");
}

/* ========================================
   BXGY HELPER: BUILD SHOPIFY INPUT
======================================== */

function getAllowFeaturedOnChannels(payload) {
  return Boolean(
    payload?.salesChannelAccess?.allowFeaturedOnSelectedChannels ??
      payload?.allowFeaturedOnChannels ??
      false
  );
}

function buildBxgyShopifyInput(payload, primaryCode) {
  const buys = payload.customerBuys;
  const gets = payload.customerGets;

  if (!buys || !gets) {
    throw new Error(
      "Customer buys and customer gets details are required."
    );
  }

  if (
    payload.context?.customerEligibility &&
    payload.context.customerEligibility !== "all"
  ) {
    throw new Error(
      "BXGY currently supports all customer eligibility only."
    );
  }

  const buyItems = buildBxgyItems(
    buys.itemsSource,
    buys.items
  );

  const getItems = buildBxgyItems(
    gets.itemsSource,
    gets.items
  );

  let buysValue;

  if (buys.requirementType === "amount") {
    const amount = Number(buys.minimumPurchaseAmount);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Invalid minimum purchase amount.");
    }

    buysValue = {
      amount: String(amount),
    };
  } else {
    const quantity = Number(buys.quantity);

    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error("Invalid customer buys quantity.");
    }

    buysValue = {
      quantity: String(quantity),
    };
  }

  const getsQuantity = Number(gets.quantity);
  const percentage = Number(gets.value?.percentage);

  if (!Number.isInteger(getsQuantity) || getsQuantity <= 0) {
    throw new Error("Invalid customer gets quantity.");
  }

  if (
    !Number.isFinite(percentage) ||
    percentage <= 0 ||
    percentage > 1
  ) {
    throw new Error(
      "BXGY percentage must be greater than 0 and no more than 100%."
    );
  }

  const parsedUsesPerOrderLimit = Number(gets.maxUsesPerOrder || 1);

  if (!Number.isInteger(parsedUsesPerOrderLimit) || parsedUsesPerOrderLimit <= 0) {
    throw new Error("Invalid uses per order limit.");
  }

  const input = {
    title: payload.title,

    startsAt: payload.startsAt,
    ...(payload.endsAt ? { endsAt: payload.endsAt } : {}),

    customerBuys: {
      items: buyItems,
      value: buysValue,
    },

    customerGets: {
      items: getItems,
      value: {
        discountOnQuantity: {
          quantity: String(getsQuantity),
          effect: {
            percentage,
          },
        },
      },
    },

    // DiscountCodeBxgyInput expects Int (number), whereas DiscountAutomaticBxgyInput expects UnsignedInt64 (string)
    usesPerOrderLimit: primaryCode
      ? parsedUsesPerOrderLimit
      : String(parsedUsesPerOrderLimit),
  };

  if (primaryCode) {
    input.code = primaryCode;

    input.appliesOncePerCustomer = Boolean(
      payload.appliesOncePerCustomer
    );

    if (payload.usageLimit != null && payload.usageLimit !== "") {
      const parsedUsageLimit = Number(payload.usageLimit);
      if (!Number.isInteger(parsedUsageLimit) || parsedUsageLimit <= 0) {
        throw new Error("Invalid total usage limit.");
      }
      input.usageLimit = parsedUsageLimit;
    }

    input.context = {
      all: "ALL",
    };
  }

  if (payload.combinesWith) {
    input.combinesWith = payload.combinesWith;
  }

  if (Array.isArray(payload.tags) && payload.tags.length) {
    input.tags = payload.tags;
  }

  return input;
}

/* ========================================
   CREATE BXGY DISCOUNT WITH INFLUENCER COUPONS
======================================== */

export async function createBxgyDiscountWithCouponsService(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid BXGY discount payload.");
  }

  const coupons = (payload.influencerCoupons || []).map((item) => ({
    ...item,
    couponCode: String(item.couponCode || "")
      .trim()
      .toUpperCase(),
  }));

  if (!coupons.length) {
    throw new Error(
      "At least one influencer coupon is required."
    );
  }

  if (coupons.length > 250) {
    throw new Error(
      "Maximum 250 influencer coupons are supported per campaign."
    );
  }

  if (coupons.some((item) => !item.couponCode)) {
    throw new Error("Invalid influencer coupon code found.");
  }

  const uniqueCodes = new Set(
    coupons.map((item) => item.couponCode)
  );

  if (uniqueCodes.size !== coupons.length) {
    throw new Error("Duplicate influencer coupon codes found.");
  }

  const shopifyInput = buildBxgyShopifyInput(
    payload,
    coupons[0].couponCode
  );
  const allowFeaturedOnChannels = getAllowFeaturedOnChannels(payload);

  const discount = await createDiscountService(
    "buy_x_get_y",
    shopifyInput
  );

  const remainingCodes = coupons
    .slice(1)
    .map((item) => item.couponCode);

  let bulkCreation = null;

  if (remainingCodes.length) {
    bulkCreation = await addDiscountRedeemCodesService(
      discount.id,
      remainingCodes
    );
  }

  return {
    discountId: discount.id,
    discountType: discount.discountType,
    allowFeaturedOnChannels,
    primaryCode: coupons[0].couponCode,
    influencerCoupons: coupons,
    bulkCreation,
  };
}

export async function createAutomaticBxgyDiscountService(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid automatic BXGY discount payload.");
  }

  if (!String(payload.title || "").trim()) {
    throw new Error("Discount title is required.");
  }

  const shopifyInput = buildBxgyShopifyInput(payload, null);
  const allowFeaturedOnChannels = getAllowFeaturedOnChannels(payload);

  const discount = await createDiscountService(
    "automatic_buy_x_get_y",
    shopifyInput
  );

  return {
    discountId: discount.id,
    discountType: discount.discountType,
    allowFeaturedOnChannels,
  };
}

export async function deleteDiscountService(discountId, isAutomatic = false) {
  const mutation = isAutomatic
    ? `
      mutation DeleteAutomaticDiscount($id: ID!) {
        discountAutomaticDelete(id: $id) {
          deletedAutomaticDiscountId
          userErrors {
            field
            message
          }
        }
      }
    `
    : `
      mutation DeleteCodeDiscount($id: ID!) {
        discountCodeDelete(id: $id) {
          deletedCodeDiscountId
          userErrors {
            field
            message
          }
        }
      }
    `;

  const data = await shopifyGraphqlRequest(mutation, { id: discountId });
  const result = isAutomatic
    ? data?.discountAutomaticDelete
    : data?.discountCodeDelete;

  if (result?.userErrors?.length) {
    throw new Error(
      result.userErrors.map((error) => error.message).join(", ")
    );
  }

  return {
    deletedId:
      result?.deletedAutomaticDiscountId ||
      result?.deletedCodeDiscountId ||
      discountId,
  };
}