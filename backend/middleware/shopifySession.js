import { verifySessionToken } from "../lib/sessionToken.js";
import { getOfflineAccessToken } from "../lib/shopifyTokens.js";
import { runWithShop } from "../lib/tenantContext.js";

/**
 * Embedded app ki har API call par App Bridge ka session token (ID token)
 * `Authorization: Bearer <token>` header mein aata hai.
 * Yeh middleware token verify karta hai, pehli baar install par token exchange
 * karta hai, aur request ko us shop ke context mein chalata hai.
 */
export function requireShopifySession(req, res, next) {
  res.setHeader("Cache-Control", "no-store");

  const header = req.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.setHeader("X-Shopify-Retry-Invalid-Session-Request", "1");
    return res.status(401).json({ error: "Missing Shopify session token." });
  }

  let session;
  try {
    session = verifySessionToken(match[1]);
  } catch (error) {
    res.setHeader("X-Shopify-Retry-Invalid-Session-Request", "1");
    return res.status(401).json({ error: `Invalid session token: ${error.message}` });
  }

  const idToken = match[1];
  req.shop = session.shop;
  req.shopifyUserId = session.userId;

  return runWithShop(session.shop, async () => {
    try {
      // Pehli request par (install ke baad) offline token bana lo
      await getOfflineAccessToken(session.shop, { idToken });
    } catch (error) {
      console.error(`Token exchange failed for ${session.shop}:`, error.message);
      return res.status(401).json({ error: "Could not authorize this store. Please reopen the app." });
    }
    return next();
  }, { idToken });
}
