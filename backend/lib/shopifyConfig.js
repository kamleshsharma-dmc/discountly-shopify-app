export function getShopifyConfig() {
  return {
    apiKey: process.env.SHOPIFY_API_KEY,
    apiSecret: process.env.SHOPIFY_API_SECRET,
    apiVersion: process.env.SHOPIFY_API_VERSION || process.env.API_VERSION || "2026-10",
  };
}

// Private app: ek hi store, Admin API access token .env se (OAuth / App Bridge nahi)
export function getPrivateAppConfig() {
  return {
    shop: (process.env.SHOPIFY_STORE || "").trim(),
    accessToken: (process.env.SHOPIFY_ADMIN_TOKEN || "").trim(),
  };
}

export function isValidShop(shop) {
  return (
    typeof shop === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)
  );
}

export function assertShopifyConfig() {
  const { shop, accessToken } = getPrivateAppConfig();
  const missing = [];
  if (!shop) missing.push("SHOPIFY_STORE");
  if (!accessToken) missing.push("SHOPIFY_ADMIN_TOKEN");
  if (!process.env.ADMIN_USER) missing.push("ADMIN_USER");
  if (!process.env.ADMIN_PASSWORD) missing.push("ADMIN_PASSWORD");
  if (!process.env.JWT_SECRET) missing.push("JWT_SECRET");
  if (missing.length) {
    throw new Error(`Missing env: ${missing.join(", ")}`);
  }
  if (!isValidShop(shop)) {
    throw new Error(`SHOPIFY_STORE must look like your-store.myshopify.com (got "${shop}")`);
  }
  if (!process.env.SHOPIFY_API_SECRET) {
    console.warn("SHOPIFY_API_SECRET missing: Shopify webhooks verify nahi ho payenge.");
  }
}
