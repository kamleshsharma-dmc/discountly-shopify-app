import { getShopifyConfig } from "./shopifyConfig.js";
import { exchangeIdToken, getOfflineAccessToken } from "./shopifyTokens.js";
import { getTenantStore, requireCurrentShop } from "./tenantContext.js";

/**
 * Current request ke shop ke liye GraphQL endpoint + access token.
 * Saari services isi ka use karti hain.
 */
export async function getShopifyContext(shopOverride) {
  const shop = shopOverride || requireCurrentShop();
  const { apiVersion } = getShopifyConfig();
  const idToken = getTenantStore()?.idToken;
  const accessToken = await getOfflineAccessToken(shop, { idToken });

  return {
    shop,
    accessToken,
    endpoint: `https://${shop}/admin/api/${apiVersion}/graphql.json`,
  };
}

/** Shopify error jisme pata ho ki dobara try karna safe hai ya nahi */
export class ShopifyApiError extends Error {
  constructor(message, { retryable = false, status, userErrors } = {}) {
    super(message);
    this.name = "ShopifyApiError";
    this.retryable = retryable;
    this.status = status;
    this.userErrors = userErrors;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const backoff = (attempt) => Math.min(500 * 2 ** (attempt - 1), 15_000) + Math.floor(Math.random() * 250);

function throttleWait(cost) {
  const status = cost?.throttleStatus;
  if (!status) return 2000;
  const needed = (cost.requestedQueryCost || 50) - status.currentlyAvailable;
  return Math.max(1000, Math.ceil((needed / status.restoreRate) * 1000) + 250);
}

/**
 * GraphQL call with safe retries:
 * - API throttling (THROTTLED / 429) par wait karke retry
 * - 5xx aur network errors par exponential backoff
 * - validation (userErrors) caller khud check karta hai — woh retry nahi hote
 */
export async function shopifyGraphQL(query, variables = {}, { shop, maxRetries = 5 } = {}) {
  const context = await getShopifyContext(shop);
  const { endpoint } = context;
  let { accessToken } = context;
  let reauthorized = false;

  for (let attempt = 1; ; attempt += 1) {
    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": accessToken,
        },
        body: JSON.stringify({ query, variables }),
      });
    } catch (error) {
      if (attempt <= maxRetries) { await sleep(backoff(attempt)); continue; }
      throw new ShopifyApiError(`Network error talking to Shopify: ${error.message}`, { retryable: true });
    }

    // Saved token ab valid nahi (jaise app reinstall hui): session token se ek baar naya lo
    const idToken = getTenantStore()?.idToken;
    if (response.status === 401 && idToken && !reauthorized) {
      reauthorized = true;
      accessToken = (await exchangeIdToken(context.shop, idToken)).accessToken;
      continue;
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt <= maxRetries) {
        const retryAfter = Number(response.headers.get("retry-after")) * 1000;
        await sleep(retryAfter || backoff(attempt));
        continue;
      }
      throw new ShopifyApiError(`Shopify HTTP ${response.status}`, { retryable: true, status: response.status });
    }

    if (!response.ok) {
      throw new ShopifyApiError(`Shopify HTTP ${response.status}: ${await response.text()}`, { status: response.status });
    }

    const json = await response.json();
    if (json.errors?.length) {
      const throttled = json.errors.some((e) => e.extensions?.code === "THROTTLED");
      if (throttled && attempt <= maxRetries) {
        await sleep(throttleWait(json.extensions?.cost));
        continue;
      }
      throw new ShopifyApiError(json.errors.map((e) => e.message).join("; "), { retryable: throttled });
    }

    // Bucket lagbhag khali ho to thoda ruk jao (bulk jobs ke liye)
    const status = json.extensions?.cost?.throttleStatus;
    if (status && status.currentlyAvailable < 100) {
      await sleep(Math.ceil(((100 - status.currentlyAvailable) / status.restoreRate) * 1000));
    }
    return json.data;
  }
}

/** Mutation ke userErrors ko non-retryable error mein badalta hai */
export function assertNoUserErrors(payload, what) {
  const errors = payload?.userErrors || [];
  if (errors.length) {
    const message = errors
      .map((e) => (e.field ? `${[].concat(e.field).join(".")}: ${e.message}` : e.message))
      .join("; ");
    throw new ShopifyApiError(`${what}: ${message}`, { retryable: false, userErrors: errors });
  }
}
