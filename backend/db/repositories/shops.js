import { query } from "../pool.js";

function toMs(value) {
  return value ? new Date(value).getTime() : null;
}

function mapShop(row) {
  if (!row) return null;
  return {
    shop: row.shop,
    accessToken: row.access_token,
    scope: row.scope,
    expiresAt: toMs(row.expires_at), // milliseconds (number)
    refreshToken: row.refresh_token,
    refreshTokenExpiresAt: toMs(row.refresh_token_expires_at),
    installedAt: row.installed_at,
    uninstalledAt: row.uninstalled_at,
  };
}

export async function findActiveShop(shop) {
  const { rows } = await query(
    "SELECT * FROM shops WHERE shop = $1 AND uninstalled_at IS NULL AND access_token IS NOT NULL",
    [shop]
  );
  return mapShop(rows[0]);
}

export async function listActiveShops() {
  const { rows } = await query(
    "SELECT shop FROM shops WHERE uninstalled_at IS NULL AND access_token IS NOT NULL ORDER BY shop"
  );
  return rows.map((row) => row.shop);
}

export async function saveShopToken(shop, token) {
  const { rows } = await query(
    `INSERT INTO shops (shop, access_token, scope, expires_at, refresh_token,
                        refresh_token_expires_at, installed_at, uninstalled_at)
     VALUES ($1, $2, $3, $4, $5, $6, now(), NULL)
     ON CONFLICT (shop) DO UPDATE
       SET access_token = EXCLUDED.access_token,
           scope = EXCLUDED.scope,
           expires_at = EXCLUDED.expires_at,
           refresh_token = EXCLUDED.refresh_token,
           refresh_token_expires_at = EXCLUDED.refresh_token_expires_at,
           installed_at = CASE WHEN shops.uninstalled_at IS NOT NULL
                               OR shops.installed_at IS NULL
                               THEN now() ELSE shops.installed_at END,
           uninstalled_at = NULL,
           updated_at = now()
     RETURNING *`,
    [
      shop,
      token.accessToken,
      token.scope || "",
      token.expiresAt ? new Date(token.expiresAt) : null,
      token.refreshToken || null,
      token.refreshTokenExpiresAt ? new Date(token.refreshTokenExpiresAt) : null,
    ]
  );
  return mapShop(rows[0]);
}

export async function markShopUninstalled(shop) {
  await query(
    `UPDATE shops
        SET uninstalled_at = now(), access_token = NULL, refresh_token = NULL,
            updated_at = now()
      WHERE shop = $1`,
    [shop]
  );
}

// shop/redact: store ki row hatate hi CASCADE se uska saara data delete
export async function deleteShopAndData(shop) {
  const { rowCount } = await query("DELETE FROM shops WHERE shop = $1", [shop]);
  return rowCount;
}
