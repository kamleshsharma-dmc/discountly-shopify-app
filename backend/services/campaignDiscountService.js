import { shopifyGraphQL, assertNoUserErrors, ShopifyApiError } from "../lib/shopifyClient.js";

/**
 * Campaign = ek Shopify code discount (shared rule) + har influencer ka apna redeem code.
 *
 * discount_config ka shape purane campaign form (BasicDiscountForm) jaisa hi hai, taaki
 * purane campaigns bhi edit ho sakein. BXGY aur free shipping ke liye extra keys hain:
 * {
 *   discountMethod: 'percentage'|'fixed', discountValue, fixedAmountPerItem,
 *   appliesTo: 'all'|'collections'|'products', collectionIds, productIds, selectedCollections, selectedProducts,
 *   purchaseType: 'one_time'|'subscription'|'both',
 *   eligibility: 'all'|'segments'|'customers', customerSegmentIds, selectedSegments, customerIds,
 *   minimumRequirement: 'none'|'amount'|'quantity', minimumRequirementValue,
 *   limitTotalUses, usageLimit, appliesOncePerCustomer,
 *   combinesWith: { productDiscounts, orderDiscounts, shippingDiscounts },
 *   bxgy: { buyType, buyValue, buyItemsType, buyItemIds, selectedBuyItems,
 *           getQuantity, getItemsType, getItemIds, selectedGetItems, getDiscountPercent, usesPerOrderLimit },
 *   shipping: { destination: 'all'|'countries', countries: [], maxShippingPrice }
 * }
 */

export const DISCOUNT_KINDS = ["basic", "bxgy", "free_shipping"];

const toCustomerGid = (id) =>
  /^gid:\/\/shopify\/Customer\/\d+$/.test(id) ? id : /^\d+$/.test(String(id)) ? `gid://shopify/Customer/${id}` : null;

const uniq = (list) => [...new Set((Array.isArray(list) ? list : []).map((x) => String(x).trim()).filter(Boolean))];

export function validateDiscountConfig(kind, cfg = {}) {
  const errors = [];
  if (!DISCOUNT_KINDS.includes(kind)) errors.push("Choose a discount type.");

  if (kind === "basic") {
    const value = Number(cfg.discountValue);
    if (!["percentage", "fixed"].includes(cfg.discountMethod)) errors.push("Choose percentage or fixed amount.");
    if (!Number.isFinite(value) || value <= 0) errors.push("Discount value must be greater than 0.");
    if (cfg.discountMethod === "percentage" && value > 100) errors.push("Percentage cannot be more than 100.");
    if (cfg.appliesTo === "collections" && !uniq(cfg.collectionIds).length) errors.push("Select at least one collection.");
    if (cfg.appliesTo === "products" && !uniq(cfg.productIds).length) errors.push("Select at least one product.");
  }
  if (kind === "bxgy") {
    const b = cfg.bxgy || {};
    if (!(Number(b.buyValue) > 0)) errors.push("Enter what the customer must buy (quantity or amount).");
    if (!uniq(b.buyItemIds).length) errors.push("Select the products/collections the customer buys.");
    if (!uniq(b.getItemIds).length) errors.push("Select the products/collections the customer gets.");
    if (!(Number(b.getQuantity) > 0)) errors.push("Enter how many items the customer gets.");
    const pct = Number(b.getDiscountPercent ?? 100);
    if (!(pct > 0 && pct <= 100)) errors.push("Discount on the free/discounted items must be 1–100%.");
  }
  if (kind === "free_shipping") {
    const s = cfg.shipping || {};
    if (s.destination === "countries" && !uniq(s.countries).length) errors.push("Select at least one country.");
  }
  if (kind !== "bxgy" && cfg.minimumRequirement && cfg.minimumRequirement !== "none") {
    if (!(Number(cfg.minimumRequirementValue) > 0)) errors.push("Enter the minimum purchase requirement.");
  }
  if (cfg.eligibility === "segments" && !uniq(cfg.customerSegmentIds).length) errors.push("Select at least one customer segment.");
  if (cfg.eligibility === "customers") {
    const ids = uniq(cfg.customerIds);
    if (!ids.length || ids.some((id) => !toCustomerGid(id))) errors.push("Enter valid Shopify customer IDs.");
  }
  if (cfg.limitTotalUses) {
    const n = Number(cfg.usageLimit);
    if (!Number.isInteger(n) || n < 1) errors.push("Usage limit must be a positive whole number.");
  }
  return errors;
}

function itemsInput(type, ids, previous) {
  const list = uniq(ids);
  if (type === "all" || !list.length) return { all: true };
  const prev = previous || {};
  if (type === "collections") {
    const remove = prev.type === "collections" ? uniq(prev.ids).filter((id) => !list.includes(id)) : [];
    const out = { collections: { add: list, ...(remove.length ? { remove } : {}) } };
    if (prev.type === "products" && uniq(prev.ids).length) out.products = { productsToRemove: uniq(prev.ids) };
    return out;
  }
  const remove = prev.type === "products" ? uniq(prev.ids).filter((id) => !list.includes(id)) : [];
  const out = { products: { productsToAdd: list, ...(remove.length ? { productsToRemove: remove } : {}) } };
  if (prev.type === "collections" && uniq(prev.ids).length) out.collections = { remove: uniq(prev.ids) };
  return out;
}

function contextInput(cfg, prev) {
  if (!cfg.eligibility || cfg.eligibility === "all") return { all: "ALL" };
  const ctx = {};
  if (cfg.eligibility === "segments") {
    const ids = uniq(cfg.customerSegmentIds);
    const oldIds = prev?.eligibility === "segments" ? uniq(prev.customerSegmentIds) : [];
    ctx.customerSegments = { add: ids, ...(oldIds.filter((x) => !ids.includes(x)).length ? { remove: oldIds.filter((x) => !ids.includes(x)) } : {}) };
    if (prev?.eligibility === "customers") ctx.customers = { remove: uniq(prev.customerIds).map(toCustomerGid).filter(Boolean) };
    return ctx;
  }
  const ids = uniq(cfg.customerIds).map(toCustomerGid).filter(Boolean);
  const oldIds = prev?.eligibility === "customers" ? uniq(prev.customerIds).map(toCustomerGid).filter(Boolean) : [];
  ctx.customers = { add: ids, ...(oldIds.filter((x) => !ids.includes(x)).length ? { remove: oldIds.filter((x) => !ids.includes(x)) } : {}) };
  if (prev?.eligibility === "segments") ctx.customerSegments = { remove: uniq(prev.customerSegmentIds) };
  return ctx;
}

function minimumInput(cfg, isUpdate) {
  const type = cfg.minimumRequirement || "none";
  if (type === "amount") return { subtotal: { greaterThanOrEqualToSubtotal: String(cfg.minimumRequirementValue) } };
  if (type === "quantity") return { quantity: { greaterThanOrEqualToQuantity: String(Math.floor(Number(cfg.minimumRequirementValue))) } };
  // Update par purana minimum hatane ke liye explicit nulls
  return isUpdate
    ? { subtotal: { greaterThanOrEqualToSubtotal: null }, quantity: { greaterThanOrEqualToQuantity: null } }
    : null;
}

const purchaseFlags = (cfg) => ({
  appliesOnOneTimePurchase: (cfg.purchaseType || "one_time") !== "subscription",
  appliesOnSubscription: (cfg.purchaseType || "one_time") !== "one_time",
});

/**
 * Shopify input banata hai. `code` sirf create ke waqt diya jata hai (pehla redeem code).
 * Update ke waqt `previousConfig` se purane products/collections/customers hataye jaate hain.
 */
export function buildDiscountInput(kind, cfg, { title, code, startsAt, endsAt, previousConfig = null }) {
  const isUpdate = !code;
  const base = {
    title,
    ...(code ? { code } : {}),
    startsAt,
    endsAt: endsAt || null,
    context: contextInput(cfg, isUpdate ? previousConfig : null),
    combinesWith: {
      productDiscounts: Boolean(cfg.combinesWith?.productDiscounts),
      orderDiscounts: Boolean(cfg.combinesWith?.orderDiscounts),
      shippingDiscounts: Boolean(cfg.combinesWith?.shippingDiscounts),
    },
    appliesOncePerCustomer: Boolean(cfg.appliesOncePerCustomer),
    usageLimit: cfg.limitTotalUses && cfg.usageLimit ? Number(cfg.usageLimit) : null,
  };

  if (kind === "free_shipping") {
    const s = cfg.shipping || {};
    const countries = uniq(s.countries).map((c) => c.toUpperCase());
    return {
      ...base,
      ...purchaseFlags(cfg),
      minimumRequirement: minimumInput(cfg, isUpdate),
      destination: s.destination === "countries" && countries.length
        ? { countries: { add: countries, includeRestOfWorld: false } }
        : { all: true },
      maximumShippingPrice: s.maxShippingPrice ? String(s.maxShippingPrice) : null,
    };
  }

  if (kind === "bxgy") {
    const b = cfg.bxgy || {};
    const prev = previousConfig?.bxgy;
    return {
      ...base,
      customerBuys: {
        value: b.buyType === "amount" ? { amount: String(b.buyValue) } : { quantity: String(Math.floor(Number(b.buyValue) || 1)) },
        items: itemsInput(b.buyItemsType || "products", b.buyItemIds, prev && { type: prev.buyItemsType, ids: prev.buyItemIds }),
      },
      customerGets: {
        value: {
          discountOnQuantity: {
            quantity: String(Math.floor(Number(b.getQuantity) || 1)),
            effect: { percentage: Math.min(100, Math.max(1, Number(b.getDiscountPercent ?? 100))) / 100 },
          },
        },
        items: itemsInput(b.getItemsType || "products", b.getItemIds, prev && { type: prev.getItemsType, ids: prev.getItemIds }),
      },
      usesPerOrderLimit: b.usesPerOrderLimit ? String(b.usesPerOrderLimit) : null,
    };
  }

  const value = cfg.discountMethod === "fixed"
    ? { discountAmount: { amount: String(cfg.discountValue), appliesOnEachItem: Boolean(cfg.fixedAmountPerItem) } }
    : { percentage: Math.min(100, Number(cfg.discountValue)) / 100 };
  const appliesTo = cfg.appliesTo || "all";
  const prevAppliesTo = previousConfig && {
    type: previousConfig.appliesTo,
    ids: previousConfig.appliesTo === "collections" ? previousConfig.collectionIds : previousConfig.productIds,
  };
  return {
    ...base,
    minimumRequirement: minimumInput(cfg, isUpdate),
    customerGets: {
      value,
      items: itemsInput(appliesTo, appliesTo === "collections" ? cfg.collectionIds : cfg.productIds, prevAppliesTo),
      ...purchaseFlags(cfg),
    },
  };
}

// ---------------- Shopify operations ----------------

const NODE_FIELDS = `
  id
  codeDiscount {
    __typename
    ... on DiscountCodeBasic { status startsAt endsAt }
    ... on DiscountCodeBxgy { status startsAt endsAt }
    ... on DiscountCodeFreeShipping { status startsAt endsAt }
  }`;

const MUTATIONS = {
  basic: { create: ["discountCodeBasicCreate", "basicCodeDiscount", "DiscountCodeBasicInput"], update: ["discountCodeBasicUpdate", "basicCodeDiscount", "DiscountCodeBasicInput"] },
  bxgy: { create: ["discountCodeBxgyCreate", "bxgyCodeDiscount", "DiscountCodeBxgyInput"], update: ["discountCodeBxgyUpdate", "bxgyCodeDiscount", "DiscountCodeBxgyInput"] },
  free_shipping: { create: ["discountCodeFreeShippingCreate", "freeShippingCodeDiscount", "DiscountCodeFreeShippingInput"], update: ["discountCodeFreeShippingUpdate", "freeShippingCodeDiscount", "DiscountCodeFreeShippingInput"] },
};

const nodeState = (node) => ({
  id: node?.id,
  shopifyStatus: node?.codeDiscount?.status || null,
  startsAt: node?.codeDiscount?.startsAt || null,
  endsAt: node?.codeDiscount?.endsAt || null,
});

export async function createCampaignDiscount(kind, input) {
  const [name, arg, type] = MUTATIONS[kind].create;
  const data = await shopifyGraphQL(
    `mutation($input: ${type}!) { ${name}(${arg}: $input) { codeDiscountNode { ${NODE_FIELDS} } userErrors { field code message } } }`,
    { input }
  );
  assertNoUserErrors(data[name], "Create campaign discount");
  return nodeState(data[name].codeDiscountNode);
}

export async function updateCampaignDiscount(kind, id, input) {
  const [name, arg, type] = MUTATIONS[kind].update;
  const data = await shopifyGraphQL(
    `mutation($id: ID!, $input: ${type}!) { ${name}(id: $id, ${arg}: $input) { codeDiscountNode { ${NODE_FIELDS} } userErrors { field code message } } }`,
    { id, input }
  );
  assertNoUserErrors(data[name], "Update campaign discount");
  return nodeState(data[name].codeDiscountNode);
}

/** Sirf active window badalna (activate / resume / schedule) */
export function setCampaignWindow(kind, id, { startsAt, endsAt }) {
  return updateCampaignDiscount(kind, id, { startsAt, endsAt: endsAt || null });
}

export async function deactivateCampaignDiscount(id) {
  const data = await shopifyGraphQL(
    `mutation($id: ID!) { discountCodeDeactivate(id: $id) { codeDiscountNode { ${NODE_FIELDS} } userErrors { field code message } } }`,
    { id }
  );
  assertNoUserErrors(data.discountCodeDeactivate, "Deactivate campaign discount");
  return nodeState(data.discountCodeDeactivate.codeDiscountNode);
}

export async function deleteCampaignDiscount(id) {
  const data = await shopifyGraphQL(
    "mutation($id: ID!) { discountCodeDelete(id: $id) { deletedCodeDiscountId userErrors { field code message } } }",
    { id }
  );
  assertNoUserErrors(data.discountCodeDelete, "Delete campaign discount");
}

/** Shopify discount par tags jodna / hatana. Tags API code discount ko DiscountNode ID se pehchanti hai (number wahi rehta hai) */
export async function changeDiscountTags(id, action, tags) {
  const name = action === "remove" ? "tagsRemove" : "tagsAdd";
  const data = await shopifyGraphQL(
    `mutation($id: ID!, $tags: [String!]!) { ${name}(id: $id, tags: $tags) { userErrors { field message } } }`,
    { id: `gid://shopify/DiscountNode/${String(id).split("/").pop()}`, tags }
  );
  assertNoUserErrors(data[name], action === "remove" ? "Remove tags" : "Add tags");
}

export async function fetchCampaignDiscount(id) {
  const data = await shopifyGraphQL(`query($id: ID!) { codeDiscountNode(id: $id) { ${NODE_FIELDS} } }`, { id });
  return data.codeDiscountNode ? nodeState(data.codeDiscountNode) : null;
}

/** Shopify mein set usage limit (har code par alag lagti hai). null = unlimited, undefined = discount nahi mila */
export async function fetchUsageLimit(discountId) {
  const data = await shopifyGraphQL(
    `query($id: ID!) {
      codeDiscountNode(id: $id) {
        codeDiscount {
          ... on DiscountCodeBasic { usageLimit }
          ... on DiscountCodeBxgy { usageLimit }
          ... on DiscountCodeFreeShipping { usageLimit }
        }
      }
    }`,
    { id: discountId }
  );
  return data.codeDiscountNode?.codeDiscount?.usageLimit;
}

/** Discount ke saare redeem codes: Map(CODE -> { id, usedCount }) */
export async function listRedeemCodes(discountId) {
  const out = new Map();
  let after = null;
  for (let page = 0; page < 200; page += 1) {
    const data = await shopifyGraphQL(
      `query($id: ID!, $after: String) {
        codeDiscountNode(id: $id) {
          codeDiscount {
            ... on DiscountCodeBasic { codes(first: 250, after: $after) { nodes { id code asyncUsageCount } pageInfo { hasNextPage endCursor } } }
            ... on DiscountCodeBxgy { codes(first: 250, after: $after) { nodes { id code asyncUsageCount } pageInfo { hasNextPage endCursor } } }
            ... on DiscountCodeFreeShipping { codes(first: 250, after: $after) { nodes { id code asyncUsageCount } pageInfo { hasNextPage endCursor } } }
          }
        }
      }`,
      { id: discountId, after }
    );
    const conn = data.codeDiscountNode?.codeDiscount?.codes;
    if (!conn) break;
    for (const node of conn.nodes) {
      out.set(String(node.code).toUpperCase(), { id: node.id, usedCount: node.asyncUsageCount ?? 0 });
    }
    if (!conn.pageInfo.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Codes add karta hai (max 250 per call) aur Shopify ke async bulk creation ke khatam hone ka wait karta hai.
 * Returns Map(CODE -> { redeemCodeId } | { error })
 */
export async function addRedeemCodes(discountId, codes) {
  const results = new Map();
  for (let i = 0; i < codes.length; i += 250) {
    const batch = codes.slice(i, i + 250).map((c) => String(c).toUpperCase());
    const data = await shopifyGraphQL(
      `mutation($discountId: ID!, $codes: [DiscountRedeemCodeInput!]!) {
        discountRedeemCodeBulkAdd(discountId: $discountId, codes: $codes) { bulkCreation { id done } userErrors { field code message } }
      }`,
      { discountId, codes: batch.map((code) => ({ code })) }
    );
    assertNoUserErrors(data.discountRedeemCodeBulkAdd, "Add codes");
    const creationId = data.discountRedeemCodeBulkAdd.bulkCreation.id;

    let creation;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const res = await shopifyGraphQL(
        `query($id: ID!) { discountRedeemCodeBulkCreation(id: $id) {
          done codes(first: 250) { nodes { code discountRedeemCode { id code } errors { message } } } } }`,
        { id: creationId }
      );
      creation = res.discountRedeemCodeBulkCreation;
      if (creation?.done) break;
      await sleep(1000);
    }
    if (!creation?.done) {
      throw new ShopifyApiError(`Shopify is still adding codes (bulk creation ${creationId}). Retry shortly.`, { retryable: true });
    }
    const byCode = new Map((creation.codes?.nodes || []).map((n) => [String(n.code).toUpperCase(), n]));
    for (const code of batch) {
      const n = byCode.get(code);
      if (n?.discountRedeemCode?.id && !n.errors?.length) results.set(code, { redeemCodeId: n.discountRedeemCode.id });
      else results.set(code, { error: n?.errors?.map((e) => e.message).join(", ") || "Shopify did not confirm this code." });
    }
  }
  return results;
}

/** Redeem codes Shopify se hatata hai (code checkout par kaam karna band) aur job khatam hone ka wait karta hai. */
export async function deleteRedeemCodes(discountId, redeemCodeIds) {
  for (let i = 0; i < redeemCodeIds.length; i += 250) {
    const ids = redeemCodeIds.slice(i, i + 250);
    const data = await shopifyGraphQL(
      `mutation($discountId: ID!, $ids: [ID!]) {
        discountCodeRedeemCodeBulkDelete(discountId: $discountId, ids: $ids) { job { id done } userErrors { field code message } }
      }`,
      { discountId, ids }
    );
    assertNoUserErrors(data.discountCodeRedeemCodeBulkDelete, "Remove codes");
    const job = data.discountCodeRedeemCodeBulkDelete.job;
    if (job && !job.done) {
      for (let attempt = 0; attempt < 60; attempt += 1) {
        const res = await shopifyGraphQL("query($id: ID!) { job(id: $id) { done } }", { id: job.id });
        if (res.job?.done) break;
        await sleep(1000);
      }
    }
  }
}

export function toCouponStatus(shopifyStatus) {
  if (shopifyStatus === "ACTIVE") return "Active";
  if (shopifyStatus === "SCHEDULED") return "Scheduled";
  if (shopifyStatus === "EXPIRED") return "Expired";
  return "Active";
}

export const legacyDiscountType = (kind, cfg) =>
  kind === "bxgy" ? "buy_x_get_y" : kind === "free_shipping" ? "free_shipping"
    : cfg?.appliesTo === "all" ? "amount_off_order" : "amount_off_products";
