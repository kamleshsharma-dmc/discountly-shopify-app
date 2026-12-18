import { query } from "../db/pool.js";
import { currentShop } from "../db/repositories/helpers.js";

function mapLog(row) {
  return {
    _id: row.id,
    time: row.time,
    id: row.discount_id,
    name: row.name,
    code: row.code,
    success: row.success,
    message: row.message,
  };
}

// Get latest 200 activity logs
export async function readActivityLogs() {
  const { rows } = await query(
    `SELECT * FROM activity_logs
      WHERE shop = $1
      ORDER BY time DESC
      LIMIT 200`,
    [currentShop()]
  );
  return rows.map(mapLog);
}

// Save activity logs
export async function appendActivityLogs(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return readActivityLogs();
  }

  const shop = currentShop();
  const params = [];
  const values = entries.map((entry) => {
    params.push(
      shop,
      entry.time ? new Date(entry.time) : new Date(),
      String(entry.id ?? ""),
      entry.name ?? "Unknown Discount",
      entry.code ?? "—",
      Boolean(entry.success),
      entry.message ?? ""
    );
    const base = params.length - 7;
    return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7})`;
  });

  await query(
    `INSERT INTO activity_logs (shop, time, discount_id, name, code, success, message)
     VALUES ${values.join(", ")}`,
    params
  );

  return readActivityLogs();
}

// Clear all activity logs (sirf is store ke)
export async function clearActivityLogs() {
  await query("DELETE FROM activity_logs WHERE shop = $1", [currentShop()]);
  return [];
}
