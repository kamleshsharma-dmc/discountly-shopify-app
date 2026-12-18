import { query } from "../pool.js";
import { getCurrentShop } from "../../lib/tenantContext.js";

/**
 * Audit trail: kisne, kab, kya kiya, kitne records par, aur result kya raha.
 * Existing activity_logs table hi use hoti hai (naye columns migration 002 mein),
 * isliye purana Discounts -> Activity log screen bhi chalta rehta hai.
 */
export async function logAudit({
  shop = getCurrentShop(),
  actor = "System",
  action,
  entityType,
  entityId = null,
  summary,
  outcome = "success",
  affectedCount = 1,
  details = {},
  code = "—",
}) {
  if (!shop) return;
  try {
    await query(
      `INSERT INTO activity_logs (shop, discount_id, name, code, success, message,
                                  actor, action, entity_type, entity_id, outcome, affected_count, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        shop, String(entityId ?? ""), String(summary).slice(0, 200), code,
        outcome === "success" || outcome === "info", summary,
        actor, action, entityType, entityId == null ? null : String(entityId),
        outcome, affectedCount, JSON.stringify(details || {}),
      ]
    );
  } catch (error) {
    console.error("Audit log write failed:", error.message);
  }
}

export async function listAudit(shop, f = {}) {
  const params = [shop];
  const where = ["shop = $1"];
  const add = (sql, v) => { params.push(v); where.push(sql.replace("?", `$${params.length}`)); };
  if (f.entityType) add("entity_type = ?", f.entityType);
  if (f.entityId) add("entity_id = ?", String(f.entityId));
  if (f.outcome) add("outcome = ?", f.outcome);
  if (f.actor) add("actor ILIKE ?", `%${f.actor}%`);
  if (f.search) add("message ILIKE ?", `%${f.search}%`);
  if (f.from) add("time >= ?", f.from);
  if (f.to) add("time <= ?", f.to);
  const pageSize = Math.min(200, Number(f.pageSize) || 50);
  const page = Math.max(1, Number(f.page) || 1);
  const total = (await query(`SELECT count(*)::int AS n FROM activity_logs WHERE ${where.join(" AND ")}`, params)).rows[0].n;
  const { rows } = await query(
    `SELECT id, time, actor, action, entity_type, entity_id, message AS summary, outcome, affected_count, details, code
       FROM activity_logs WHERE ${where.join(" AND ")}
      ORDER BY time DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    params
  );
  return { logs: rows, total, page, pageSize };
}

export async function notify({ shop = getCurrentShop(), kind, title, message = "", link = "", dedupeKey = null }) {
  if (!shop) return;
  try {
    await query(
      `INSERT INTO notifications (shop, kind, title, message, link, dedupe_key)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [shop, kind, title, message, link, dedupeKey]
    );
  } catch (error) {
    console.error("Notification write failed:", error.message);
  }
}
