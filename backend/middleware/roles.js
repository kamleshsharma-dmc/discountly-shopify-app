import { query } from "../db/pool.js";
import { shopifyGraphQL } from "../lib/shopifyClient.js";

/**
 * requireShopifySession ke baad chalta hai.
 * Shopify staff user (session token ka `sub`) ko app_users mein rakhta hai aur role deta hai.
 * Store mein jo pehla staff app kholta hai woh "owner" banta hai, baaki "manager".
 *   owner > admin (bulk actions, delete, settings) > manager (campaigns, influencers, single codes) > viewer (read only)
 */
const RANK = { viewer: 0, manager: 1, admin: 2, owner: 3 };
const shopMetaLoaded = new Set();

export async function loadStaff(req, res, next) {
  try {
    const shop = req.shop;
    const userId = String(req.shopifyUserId || "unknown");
    let user = (await query("SELECT * FROM app_users WHERE shop = $1 AND shopify_user_id = $2", [shop, userId])).rows[0];
    if (!user) {
      // "admin:..." = purane username/password login ki row, asli Shopify staff nahi
      const { n } = (await query("SELECT count(*)::int AS n FROM app_users WHERE shop = $1 AND shopify_user_id NOT LIKE 'admin:%'", [shop])).rows[0];
      user = (await query(
        `INSERT INTO app_users (shop, shopify_user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT (shop, shopify_user_id) DO UPDATE SET last_seen_at = now() RETURNING *`,
        [shop, userId, n === 0 ? "owner" : "manager"]
      )).rows[0];
    } else {
      query("UPDATE app_users SET last_seen_at = now() WHERE id = $1", [user.id]).catch(() => {});
    }
    req.staff = { id: user.id, shopifyUserId: userId, role: user.role, label: user.name || user.email || `Staff #${userId}` };

    if (!shopMetaLoaded.has(shop)) {
      const meta = (await query("SELECT currency FROM shops WHERE shop = $1", [shop])).rows[0];
      if (!meta?.currency) {
        try {
          const data = await shopifyGraphQL("{ shop { name currencyCode } }", {}, { maxRetries: 1 });
          await query("UPDATE shops SET currency = $2, shop_name = $3 WHERE shop = $1", [shop, data.shop.currencyCode, data.shop.name]);
        } catch (error) {
          console.error("Shop details fetch failed:", error.message);
        }
      }
      shopMetaLoaded.add(shop);
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRole(min) {
  return (req, res, next) => {
    if (RANK[req.staff?.role] >= RANK[min]) return next();
    return res.status(403).json({ success: false, message: `This action needs the "${min}" role or higher. Ask an admin in Settings → Users & permissions.` });
  };
}

// Purane routes (discounts, influencers, coupons): viewer sirf dekh sakta hai
const managerOnly = requireRole("manager");
export function requireWriteAccess(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD") return next();
  return managerOnly(req, res, next);
}

export const actorOf = (req) => req.staff?.label || "System";
