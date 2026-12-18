import crypto from "crypto";
import { sendInventoryEmail } from "../services/inventoryEmailService.js";
import ShopifyToken from "../models/ShopifyToken.js";

const DEFAULT_SCOPES = "read_products,read_inventory,read_locations";

function getShopifyConfig() {
  return {
    apiKey: process.env.SHOPIFY_API_KEY,
    apiSecret: process.env.SHOPIFY_API_SECRET,
    scopes: process.env.SHOPIFY_SCOPES || DEFAULT_SCOPES,
    hostUrl: process.env.HOST_URL,
    apiVersion: process.env.API_VERSION || "2026-10",
  };
}

function isValidShop(shop) {
  return (
    typeof shop === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)
  );
}

function verifyOAuthHmac(query) {
  const { apiSecret } = getShopifyConfig();
  const { hmac, signature, ...rest } = query;
  if (!hmac || !apiSecret) return false;

  const message = Object.keys(rest)
    .sort()
    .map((key) => {
      const val = Array.isArray(rest[key])
        ? `[${rest[key].map((v) => `"${v}"`).join(", ")}]`
        : rest[key];
      return `${key}=${val}`;
    })
    .join("&");

  const digest = crypto
    .createHmac("sha256", apiSecret)
    .update(message)
    .digest("hex");

  const a = Buffer.from(hmac, "utf8");
  const b = Buffer.from(digest, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// GET /api/inventory/auth?shop=your-store.myshopify.com
export function startAuth(req, res) {
  const { shop } = req.query;
  if (!isValidShop(shop)) {
    return res
      .status(400)
      .json({ message: "Valid ?shop=store.myshopify.com required" });
  }

  const { apiKey, scopes, hostUrl } = getShopifyConfig();
  const state = crypto.randomBytes(16).toString("hex");
  const redirectUri = `${hostUrl}/api/inventory/auth/callback`;

  const url =
    `https://${shop}/admin/oauth/authorize` +
    `?client_id=${encodeURIComponent(apiKey)}` +
    `&scope=${encodeURIComponent(scopes)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&state=${state}`;

  return res.redirect(url);
}

// GET /api/inventory/auth/callback
export async function authCallback(req, res) {
  const { shop, code } = req.query;
  if (!isValidShop(shop) || !code) {
    return res.status(400).send("Missing shop or authorization code");
  }

  if (!verifyOAuthHmac(req.query)) {
    return res.status(401).send("Invalid HMAC signature");
  }

  const { apiKey, apiSecret } = getShopifyConfig();

  try {
    const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: apiKey,
        client_secret: apiSecret,
        code,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(500).send(`Token exchange failed: ${errText}`);
    }

    const data = await response.json();

    await ShopifyToken.findOneAndUpdate(
      { shop },
      {
        shop,
        accessToken: data.access_token,
        expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : null,
        refreshToken: data.refresh_token || null,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.send(
      `<h3>Authorized for ${shop}</h3><p>Token MongoDB mein save ho gaya hai. Excel report mail bhejne ke liye: <code>POST /api/inventory/send-mail?shop=${shop}</code></p>`
    );
  } catch (err) {
    console.error("OAuth callback error:", err);
    return res.status(500).send("Error exchanging OAuth token");
  }
}

async function getValidAccessToken(shop) {
  const { apiKey, apiSecret, hostUrl } = getShopifyConfig();
  const record = await ShopifyToken.findOne({ shop });

  if (!record) {
    throw new Error(
      `No access token found for ${shop}. Visit ${hostUrl}/api/inventory/auth?shop=${shop} first.`
    );
  }

  const isExpired =
    typeof record.expiresAt === "number" &&
    Date.now() >= record.expiresAt - 60_000;

  if (isExpired && record.refreshToken) {
    const refreshRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: apiKey,
        client_secret: apiSecret,
        grant_type: "refresh_token",
        refresh_token: record.refreshToken,
      }),
    });

    if (!refreshRes.ok) {
      const errText = await refreshRes.text();
      throw new Error(`Token refresh failed: ${errText}`);
    }

    const refreshed = await refreshRes.json();
    const updatedRecord = await ShopifyToken.findOneAndUpdate(
      { shop },
      {
        accessToken: refreshed.access_token,
        expiresAt: refreshed.expires_in
          ? Date.now() + refreshed.expires_in * 1000
          : null,
        refreshToken: refreshed.refresh_token || record.refreshToken,
      },
      { new: true }
    );

    return updatedRecord.accessToken;
  }

  return record.accessToken;
}

async function fetchShopifyInventory(shop, accessToken) {
  const { apiVersion } = getShopifyConfig();
  const query = `
    query ProductInventoryReport($cursor: String) {
      products(first: 50, after: $cursor) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          title
          status
          variants(first: 50) {
            nodes {
              title
              sku
              inventoryItem {
                tracked
                inventoryLevels(first: 20) {
                  nodes {
                    location {
                      name
                    }
                    quantities(names: ["available", "on_hand", "committed", "incoming"]) {
                      name
                      quantity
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

  const items = [];
  let hasNextPage = true;
  let cursor = null;

  while (hasNextPage) {
    const res = await fetch(
      `https://${shop}/admin/api/${apiVersion}/graphql.json`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": accessToken,
        },
        body: JSON.stringify({ query, variables: { cursor } }),
      }
    );

    const json = await res.json();
    if (!res.ok || json.errors) {
      throw new Error(JSON.stringify(json.errors || json));
    }

    const conn = json.data.products;
    for (const product of conn.nodes) {
      for (const variant of product.variants.nodes) {
        const levels = variant.inventoryItem?.inventoryLevels?.nodes || [];
        const tracked = variant.inventoryItem?.tracked ?? false;

        if (!levels.length) {
          items.push({
            productTitle: product.title,
            variantTitle: variant.title,
            sku: variant.sku || "N/A",
            tracked,
            location: "Unassigned",
            available: 0,
            onHand: 0,
            committed: 0,
            incoming: 0,
          });
          continue;
        }

        for (const lvl of levels) {
          const qty = Object.fromEntries(
            (lvl.quantities || []).map((q) => [q.name, q.quantity])
          );
          items.push({
            productTitle: product.title,
            variantTitle: variant.title,
            sku: variant.sku || "N/A",
            tracked,
            location: lvl.location?.name || "Unknown Location",
            available: qty.available ?? 0,
            onHand: qty.on_hand ?? 0,
            committed: qty.committed ?? 0,
            incoming: qty.incoming ?? 0,
          });
        }
      }
    }

    hasNextPage = conn.pageInfo.hasNextPage;
    cursor = conn.pageInfo.endCursor;
  }

  return items;
}

export async function sendInventoryReportMail(shop) {
  if (!isValidShop(shop)) {
    throw new Error("Valid shop domain (*.myshopify.com) required");
  }

  const accessToken = await getValidAccessToken(shop);
  const items = await fetchShopifyInventory(shop, accessToken);
  const reportDate = new Date().toISOString().slice(0, 10);

  await sendInventoryEmail({ shop, reportDate, items });

  return { shop, reportDate, totalRows: items.length };
}

// POST /api/inventory/send-mail?shop=your-store.myshopify.com
export async function sendMailNow(req, res) {
  const shop =
    req.query.shop || req.body?.shop || process.env.DEFAULT_SHOPIFY_SHOP;

  try {
    const result = await sendInventoryReportMail(shop);
    return res.status(200).json({
      message: "Inventory Excel report sent via mail (no data saved)",
      ...result,
    });
  } catch (err) {
    console.error("Send mail error:", err);
    return res.status(500).json({ message: err.message });
  }
}