import { AsyncLocalStorage } from "node:async_hooks";

// Har request / webhook ka "current shop" yahan rakha jata hai.
// Isse Shopify API calls aur PostgreSQL queries (db/repositories) sahi store par scope hoti hain.
const storage = new AsyncLocalStorage();

export function runWithShop(shop, fn, extra = {}) {
  return storage.run({ shop, ...extra }, fn);
}

export function getTenantStore() {
  return storage.getStore() || null;
}

export function getCurrentShop() {
  return storage.getStore()?.shop || null;
}

export function requireCurrentShop() {
  const shop = getCurrentShop();
  if (!shop) {
    const error = new Error(
      "No shop in request context. Is the route protected by requireShopifySession?"
    );
    error.status = 500;
    throw error;
  }
  return shop;
}
