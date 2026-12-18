import crypto from "node:crypto";
import { getShopifyConfig, isValidShop } from "./shopifyConfig.js";

// App Bridge se aane wale session token (ID token / JWT) ko verify karta hai.
// Docs: https://shopify.dev/docs/apps/build/authentication-authorization/session-tokens

const CLOCK_TOLERANCE_SECONDS = 10;

function base64UrlDecode(input) {
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function verifySessionToken(token) {
  const { apiKey, apiSecret } = getShopifyConfig();
  if (!apiKey || !apiSecret) {
    throw new Error("SHOPIFY_API_KEY / SHOPIFY_API_SECRET missing");
  }

  if (typeof token !== "string") throw new Error("Missing session token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed session token");

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString("utf8"));
  if (header.alg !== "HS256") throw new Error("Unexpected token algorithm");

  const expected = crypto
    .createHmac("sha256", apiSecret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const received = base64UrlDecode(signatureB64);
  if (
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    throw new Error("Invalid session token signature");
  }

  const payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
  const now = Math.floor(Date.now() / 1000);

  if (typeof payload.exp !== "number" || payload.exp + CLOCK_TOLERANCE_SECONDS < now) {
    throw new Error("Session token expired");
  }
  if (typeof payload.nbf === "number" && payload.nbf - CLOCK_TOLERANCE_SECONDS > now) {
    throw new Error("Session token not yet valid");
  }

  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audience.includes(apiKey)) throw new Error("Session token audience mismatch");

  const shop = hostOf(payload.dest);
  if (!isValidShop(shop)) throw new Error("Invalid shop in session token");
  if (hostOf(payload.iss) !== shop) throw new Error("Session token issuer mismatch");

  return { shop, userId: payload.sub || null, payload };
}
