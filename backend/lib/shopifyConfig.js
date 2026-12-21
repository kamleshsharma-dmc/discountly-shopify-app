export function getShopifyConfig() {
  return {
    apiKey: process.env.SHOPIFY_API_KEY,
    apiSecret: process.env.SHOPIFY_API_SECRET,
    apiVersion: process.env.SHOPIFY_API_VERSION || process.env.API_VERSION || "2026-10",
  };
}

export function isValidShop(shop) {
  return (
    typeof shop === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)
  );
}

// Embedded app: Client ID + secret ke bina na session token verify hoga, na webhook
export function assertShopifyConfig() {
  const missing = ["SHOPIFY_API_KEY", "SHOPIFY_API_SECRET"].filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(`Missing env: ${missing.join(", ")}`);
  }
}
