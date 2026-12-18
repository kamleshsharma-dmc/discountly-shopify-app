import { query, withTransaction } from "../pool.js";
import {
  currentShop,
  mapJoinedInfluencer,
  JOIN_INFLUENCER_COLUMNS,
} from "./helpers.js";

function mapAssignment(row, { withInfluencer = false } = {}) {
  return {
    _id: row.id,
    influencerId: withInfluencer ? mapJoinedInfluencer(row) : row.influencer_id,
    shopifyDiscountId: row.shopify_discount_id,
    discountCode: row.discount_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SELECT_WITH_INFLUENCER = `
  SELECT a.*, ${JOIN_INFLUENCER_COLUMNS}
    FROM influencer_discount_assignments a
    LEFT JOIN influencers i ON i.shop = a.shop AND i.id = a.influencer_id`;

export async function listAssignmentsWithInfluencer() {
  const { rows } = await query(
    `${SELECT_WITH_INFLUENCER}
      WHERE a.shop = $1
      ORDER BY a.created_at DESC`,
    [currentShop()]
  );
  return rows.map((row) => mapAssignment(row, { withInfluencer: true }));
}

export async function findAssignmentsForInfluencer(influencerId) {
  const { rows } = await query(
    `${SELECT_WITH_INFLUENCER}
      WHERE a.shop = $1 AND a.influencer_id = $2
      ORDER BY a.created_at ASC`,
    [currentShop(), influencerId]
  );
  return rows.map((row) => mapAssignment(row, { withInfluencer: true }));
}

// Jo discounts kisi aur influencer ko assigned hain
export async function findAssignmentConflicts(discountIds, influencerId) {
  if (discountIds.length === 0) return [];
  const { rows } = await query(
    `${SELECT_WITH_INFLUENCER}
      WHERE a.shop = $1
        AND a.shopify_discount_id = ANY($2::text[])
        AND a.influencer_id <> $3`,
    [currentShop(), discountIds, influencerId]
  );
  return rows.map((row) => mapAssignment(row, { withInfluencer: true }));
}

// Influencer ke discounts ko diye gaye list se replace karo (ek transaction mein)
export async function replaceInfluencerAssignments(influencerId, discounts) {
  const shop = currentShop();
  const keepIds = discounts.map((d) => d.shopifyDiscountId);

  await withTransaction(async (client) => {
    await client.query(
      `DELETE FROM influencer_discount_assignments
        WHERE shop = $1 AND influencer_id = $2
          AND NOT (shopify_discount_id = ANY($3::text[]))`,
      [shop, influencerId, keepIds]
    );

    for (const discount of discounts) {
      await client.query(
        `INSERT INTO influencer_discount_assignments
           (shop, influencer_id, shopify_discount_id, discount_code)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (shop, shopify_discount_id) DO UPDATE
           SET influencer_id = EXCLUDED.influencer_id,
               discount_code = EXCLUDED.discount_code,
               updated_at = now()`,
        [shop, influencerId, discount.shopifyDiscountId, discount.discountCode]
      );
    }
  });
}

export async function findAssignmentsByCodes(codes) {
  if (codes.length === 0) return [];
  const { rows } = await query(
    `SELECT * FROM influencer_discount_assignments
      WHERE shop = $1 AND discount_code = ANY($2::text[])`,
    [currentShop(), codes]
  );
  return rows.map((row) => mapAssignment(row));
}

export async function deleteAssignmentsByDiscountIds(discountIds) {
  if (discountIds.length === 0) return 0;
  const { rowCount } = await query(
    `DELETE FROM influencer_discount_assignments
      WHERE shop = $1 AND shopify_discount_id = ANY($2::text[])`,
    [currentShop(), discountIds]
  );
  return rowCount;
}
