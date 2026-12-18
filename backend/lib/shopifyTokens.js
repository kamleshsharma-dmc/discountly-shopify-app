import {
  findActiveShop,
  saveShopToken,
  markShopUninstalled as markShopUninstalledInDb,
  deleteShopAndData,
} from "../db/repositories/shops.js";
import { getShopifyConfig, getPrivateAppConfig, isValidShop } from "./shopifyConfig.js";

// Expiring offline access tokens (public apps ke liye zaroori).
// Install par App Bridge ke ID token ko "token exchange" se offline token mein badalte hain,
// aur expire hone se pehle refresh_token se naya token lete hain.

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const inFlight = new Map(); // shop -> Promise (ek waqt par ek hi refresh/exchange)

export class ShopNotAuthorizedError extends Error {
  constructor(shop, message) {
    super(message || `Shop ${shop} has not authorized the app yet.`);
    this.name = "ShopNotAuthorizedError";
    this.status = 401;
    this.shop = shop;
  }
}

function withLock(shop, fn) {
  const running = inFlight.get(shop);
  if (running) return running;
  const promise = (async () => {
    try {
      return await fn();
    } finally {
      inFlight.delete(shop);
    }
  })();
  inFlight.set(shop, promise);
  return promise;
}

async function postTokenEndpoint(shop, params) {
  const { apiKey, apiSecret } = getShopifyConfig();
  const body = new URLSearchParams({
    client_id: apiKey,
    client_secret: apiSecret,
    ...params,
  });

  const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });

  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    const error = new Error(
      `Shopify token endpoint ${response.status}: ${data.error_description || data.error || text}`
    );
    error.status = response.status;
    error.code = data.error;
    throw error;
  }
  return data;
}

async function saveToken(shop, data) {
  const now = Date.now();
  return saveShopToken(shop, {
    accessToken: data.access_token,
    scope: data.scope || "",
    expiresAt: data.expires_in ? now + data.expires_in * 1000 : null,
    refreshToken: data.refresh_token || null,
    refreshTokenExpiresAt: data.refresh_token_expires_in
      ? now + data.refresh_token_expires_in * 1000
      : null,
  });
}

// App Bridge ID token -> expiring offline access token
export function exchangeIdToken(shop, idToken) {
  if (!isValidShop(shop)) throw new Error("Invalid shop");
  return withLock(shop, async () => {
    const data = await postTokenEndpoint(shop, {
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: idToken,
      subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
      requested_token_type: "urn:shopify:params:oauth:token-type:offline-access-token",
      expiring: "1",
    });
    return saveToken(shop, data);
  });
}

function refreshToken(shop, record) {
  return withLock(shop, async () => {
    // Doosri request ne shayad already refresh kar diya ho
    const latest = await findActiveShop(shop);
    if (latest && !needsRefresh(latest)) return latest;

    const data = await postTokenEndpoint(shop, {
      grant_type: "refresh_token",
      refresh_token: (latest || record).refreshToken,
    });
    return saveToken(shop, data);
  });
}

function needsRefresh(record) {
  return (
    typeof record.expiresAt === "number" &&
    Date.now() >= record.expiresAt - REFRESH_MARGIN_MS
  );
}

export async function findTokenRecord(shop) {
  return findActiveShop(shop);
}

/**
 * Shop ka valid offline access token deta hai.
 * idToken (agar request ke saath mila ho) ka use fallback ke liye hota hai jab
 * token na ho ya refresh fail ho jaye.
 */
export async function getOfflineAccessToken(shop, { idToken } = {}) {
  // Private app: .env ka Admin API token hi use hota hai
  const privateApp = getPrivateAppConfig();
  if (privateApp.accessToken && shop === privateApp.shop) return privateApp.accessToken;

  let record = await findTokenRecord(shop);

  if (!record) {
    if (!idToken) throw new ShopNotAuthorizedError(shop);
    record = await exchangeIdToken(shop, idToken);
    return record.accessToken;
  }

  if (needsRefresh(record)) {
    if (record.refreshToken) {
      try {
        record = await refreshToken(shop, record);
      } catch (error) {
        if (!idToken) {
          throw new ShopNotAuthorizedError(shop, `Token refresh failed for ${shop}: ${error.message}`);
        }
        record = await exchangeIdToken(shop, idToken);
      }
    } else if (idToken) {
      record = await exchangeIdToken(shop, idToken);
    } else {
      throw new ShopNotAuthorizedError(shop, `Token for ${shop} expired; merchant must open the app.`);
    }
  }

  return record.accessToken;
}

export async function markShopUninstalled(shop) {
  await markShopUninstalledInDb(shop);
}

/**
 * Private app ke store ki row `shops` table mein bana/update karta hai
 * (baaki saari tables ka foreign key isi par hai).
 */
export async function ensurePrivateAppShop() {
  const { shop, accessToken } = getPrivateAppConfig();
  await saveShopToken(shop, { accessToken });
  return shop;
}

// shop/redact: store aur uska saara data (CASCADE) delete
export async function deleteShopToken(shop) {
  await deleteShopAndData(shop);
}
