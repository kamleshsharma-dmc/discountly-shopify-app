import { query } from "../db/pool.js";
import { isValidId } from "../db/repositories/helpers.js";
import { refreshTimeStatuses } from "../db/repositories/campaigns.js";
import {
  summary, campaignPerformance, influencerPerformance, codePerformance, trends, alerts, orderList, toCsv,
} from "../db/repositories/reports.js";
import { listAudit, logAudit, notify } from "../db/repositories/audit.js";
import { actorOf } from "../middleware/roles.js";
import { enqueueJob } from "../services/jobService.js";
import { newPortalToken } from "../services/codeGenerator.js";

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const money = (n) => Number(n || 0).toFixed(2);

const filters = (q) => ({
  from: q.from || undefined,
  to: q.to || undefined,
  campaignId: q.campaignId && isValidId(q.campaignId) ? q.campaignId : undefined,
  influencerId: q.influencerId && isValidId(q.influencerId) ? q.influencerId : undefined,
  status: q.status || undefined,
  codeStatus: q.codeStatus || undefined,
});

async function shopCurrency(shop) {
  return (await query("SELECT currency FROM shops WHERE shop = $1", [shop])).rows[0]?.currency || "INR";
}

// ---------------- dashboard + reports ----------------

export async function campaignDashboard(req, res) {
  await refreshTimeStatuses(req.shop);
  const f = filters(req.query);
  const [sum, camps, infs, codes, trend, al, currency] = await Promise.all([
    summary(req.shop, f), campaignPerformance(req.shop, f), influencerPerformance(req.shop, f),
    codePerformance(req.shop, f), trends(req.shop, f), alerts(req.shop), shopCurrency(req.shop),
  ]);
  // Notifications request par (cron ke bina)
  for (const c of al.endingSoon) {
    await notify({ kind: "campaign_ending", title: `Campaign "${c.name}" ends soon`,
      message: `Ends ${new Date(c.ends_at).toUTCString()}. Its codes stop working automatically.`,
      link: `/campaigns/${c.id}`, dedupeKey: `ending-${c.id}-${new Date(c.ends_at).toISOString().slice(0, 10)}` });
  }
  const notifications = (await query("SELECT * FROM notifications WHERE shop = $1 AND read_at IS NULL ORDER BY created_at DESC LIMIT 10", [req.shop])).rows;
  return res.json({
    success: true, currency, summary: sum, campaigns: camps.slice(0, 10),
    topInfluencers: infs.filter((i) => i.orders > 0).slice(0, 5), codes: codes.slice(0, 10),
    trends: trend, alerts: al, notifications,
  });
}

const CSV = {
  campaigns: [
    { label: "campaign", key: "name" }, { label: "status", key: "status" }, { label: "starts_at", key: "starts_at" }, { label: "ends_at", key: "ends_at" },
    { label: "influencers", key: "influencers" }, { label: "codes", key: "codes" }, { label: "active_codes", key: "active_codes" },
    { label: "orders", key: "orders" }, { label: "revenue", value: (r) => money(r.revenue) }, { label: "discount", value: (r) => money(r.discount) },
    { label: "commission", value: (r) => money(r.commission) },
  ],
  influencers: [
    { label: "influencer", key: "name" }, { label: "email", key: "email" }, { label: "platform", key: "platform" }, { label: "handle", key: "handle" },
    { label: "status", key: "status" }, { label: "campaigns", key: "campaigns" }, { label: "codes", key: "codes" }, { label: "orders", key: "orders" },
    { label: "revenue", value: (r) => money(r.revenue) }, { label: "discount", value: (r) => money(r.discount) }, { label: "commission", value: (r) => money(r.commission) },
  ],
  codes: [
    { label: "code", key: "code" }, { label: "status", key: "status" }, { label: "campaign", key: "campaign_name" }, { label: "influencer", key: "influencer_name" },
    { label: "orders", key: "orders" }, { label: "revenue", value: (r) => money(r.revenue) }, { label: "discount", value: (r) => money(r.discount) },
    { label: "commission", value: (r) => money(r.commission) }, { label: "last_order_at", key: "last_order_at" },
  ],
};

export async function report(req, res) {
  await refreshTimeStatuses(req.shop);
  const kind = req.params.kind;
  const f = filters(req.query);
  let rows;
  if (kind === "summary") return res.json({ success: true, summary: await summary(req.shop, f), currency: await shopCurrency(req.shop) });
  if (kind === "trends") return res.json({ success: true, rows: await trends(req.shop, f), currency: await shopCurrency(req.shop) });
  if (kind === "orders") return res.json({ success: true, rows: await orderList(req.shop, f), currency: await shopCurrency(req.shop) });
  if (kind === "campaigns") rows = await campaignPerformance(req.shop, f);
  else if (kind === "influencers") rows = await influencerPerformance(req.shop, f);
  else if (kind === "codes") rows = await codePerformance(req.shop, f);
  else return fail(res, 404, "Unknown report.");
  if (req.query.format === "csv") {
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="${kind}-report.csv"`);
    return res.send(toCsv(rows, CSV[kind]));
  }
  return res.json({ success: true, rows, currency: await shopCurrency(req.shop) });
}

export async function importOrders(req, res) {
  const job = await enqueueJob({ shop: req.shop, type: "import_orders", params: { since: req.body?.since || null }, actor: actorOf(req) });
  return res.json({ success: true, job });
}

// ---------------- audit + notifications ----------------

export async function auditLogs(req, res) {
  return res.json({ success: true, ...(await listAudit(req.shop, req.query)) });
}

export async function listNotifications(req, res) {
  const { rows } = await query("SELECT * FROM notifications WHERE shop = $1 ORDER BY created_at DESC LIMIT 100", [req.shop]);
  return res.json({ success: true, notifications: rows });
}

export async function markNotificationsRead(req, res) {
  if (req.params.id && isValidId(req.params.id)) await query("UPDATE notifications SET read_at = now() WHERE id = $1 AND shop = $2", [req.params.id, req.shop]);
  else await query("UPDATE notifications SET read_at = now() WHERE shop = $1 AND read_at IS NULL", [req.shop]);
  return res.json({ success: true });
}

// ---------------- templates ----------------

export async function listTemplates(req, res) {
  const { rows } = await query("SELECT * FROM campaign_templates WHERE shop = $1 ORDER BY created_at DESC", [req.shop]);
  return res.json({ success: true, templates: rows });
}

export async function getTemplate(req, res) {
  if (!isValidId(req.params.id)) return fail(res, 400, "Invalid template ID.");
  const t = (await query("SELECT * FROM campaign_templates WHERE id = $1 AND shop = $2", [req.params.id, req.shop])).rows[0];
  if (!t) return fail(res, 404, "Template not found.");
  return res.json({ success: true, template: t });
}

export async function createTemplate(req, res) {
  const b = req.body || {};
  if (!String(b.name || "").trim()) return fail(res, 400, "Template name is required.");
  if (!b.config?.discountConfig) return fail(res, 400, "Template needs discount settings.");
  const t = (await query(
    "INSERT INTO campaign_templates (shop, name, description, config, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *",
    [req.shop, b.name.trim(), b.description || "", JSON.stringify(b.config), actorOf(req)]
  )).rows[0];
  await logAudit({ actor: actorOf(req), action: "template_created", entityType: "template", entityId: t.id, summary: `Created template "${t.name}"` });
  return res.status(201).json({ success: true, template: t });
}

export async function deleteTemplate(req, res) {
  if (!isValidId(req.params.id)) return fail(res, 400, "Invalid template ID.");
  const t = (await query("DELETE FROM campaign_templates WHERE id = $1 AND shop = $2 RETURNING name", [req.params.id, req.shop])).rows[0];
  if (!t) return fail(res, 404, "Template not found.");
  await logAudit({ actor: actorOf(req), action: "template_deleted", entityType: "template", entityId: req.params.id, summary: `Deleted template "${t.name}"` });
  return res.json({ success: true });
}

// ---------------- settings: users & permissions, defaults ----------------

export async function getSettings(req, res) {
  const shop = (await query("SELECT shop, shop_name, currency, scope, installed_at, settings FROM shops WHERE shop = $1", [req.shop])).rows[0];
  const users = (await query("SELECT id, shopify_user_id, name, email, role, last_seen_at FROM app_users WHERE shop = $1 ORDER BY created_at", [req.shop])).rows;
  const required = ["read_discounts", "write_discounts", "read_orders", "read_products", "read_customers"];
  const granted = String(shop?.scope || "").split(",").map((s) => s.trim()).filter(Boolean);
  return res.json({ success: true, shop, me: req.staff, users, requiredScopes: required, grantedScopes: granted });
}

export async function updateSettings(req, res) {
  const s = req.body?.settings || {};
  const clean = {
    defaultPrefix: String(s.defaultPrefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20),
    defaultCodeStyle: ["legacy", "random", "handle"].includes(s.defaultCodeStyle) ? s.defaultCodeStyle : "legacy",
    defaultCommissionType: ["none", "percentage", "fixed_per_order"].includes(s.defaultCommissionType) ? s.defaultCommissionType : "none",
    defaultCommissionValue: Math.max(0, Number(s.defaultCommissionValue) || 0),
  };
  await query("UPDATE shops SET settings = $2 WHERE shop = $1", [req.shop, JSON.stringify(clean)]);
  await logAudit({ actor: actorOf(req), action: "settings_updated", entityType: "settings", summary: "Updated default settings", details: clean });
  return res.json({ success: true, settings: clean });
}

export async function updateUser(req, res) {
  if (!isValidId(req.params.id)) return fail(res, 400, "Invalid user.");
  const target = (await query("SELECT * FROM app_users WHERE id = $1 AND shop = $2", [req.params.id, req.shop])).rows[0];
  if (!target) return fail(res, 404, "User not found.");
  const role = req.body?.role ?? target.role;
  if (!["owner", "admin", "manager", "viewer"].includes(role)) return fail(res, 400, "Invalid role.");
  if ((role === "owner" || target.role === "owner") && req.staff.role !== "owner" && role !== target.role) return fail(res, 403, "Only an owner can change owner access.");
  if (target.role === "owner" && role !== "owner") {
    const { n } = (await query("SELECT count(*)::int AS n FROM app_users WHERE shop = $1 AND role = 'owner'", [req.shop])).rows[0];
    if (n <= 1) return fail(res, 400, "There must be at least one owner.");
  }
  const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 80) : target.name;
  const email = req.body?.email !== undefined ? String(req.body.email).trim().slice(0, 120) : target.email;
  await query("UPDATE app_users SET role = $2, name = $3, email = $4 WHERE id = $1", [target.id, role, name, email]);
  await logAudit({ actor: actorOf(req), action: "user_updated", entityType: "user", entityId: target.id,
    summary: `Updated ${name || `staff #${target.shopify_user_id}`}: role ${target.role} → ${role}` });
  return res.json({ success: true });
}

// ---------------- influencer portal ----------------

export async function setPortalAccess(req, res) {
  if (!isValidId(req.params.id)) return fail(res, 400, "Invalid influencer.");
  const inf = (await query("SELECT * FROM influencers WHERE id = $1 AND shop = $2", [req.params.id, req.shop])).rows[0];
  if (!inf) return fail(res, 404, "Influencer not found.");
  const enabled = Boolean(req.body?.enabled);
  const regenerate = Boolean(req.body?.regenerate);
  const token = regenerate || !inf.portal_token ? newPortalToken() : inf.portal_token;
  await query("UPDATE influencers SET portal_enabled = $2, portal_token = $3, updated_at = now() WHERE id = $1", [inf.id, enabled, token]);
  await logAudit({ actor: actorOf(req), action: regenerate ? "portal_link_regenerated" : enabled ? "portal_enabled" : "portal_disabled",
    entityType: "influencer", entityId: inf.id, summary: `${regenerate ? "Regenerated portal link for" : enabled ? "Enabled portal for" : "Disabled portal for"} ${inf.name}` });
  return res.json({ success: true, portalEnabled: enabled, portalToken: token });
}

/** Public (bina Shopify session ke) — token se sirf us influencer ka data, koi customer data nahi */
export async function portalData(req, res) {
  const inf = (await query(
    `SELECT i.*, s.shop_name, s.currency FROM influencers i JOIN shops s ON s.shop = i.shop
      WHERE i.portal_token = $1 AND i.portal_enabled AND s.uninstalled_at IS NULL`,
    [String(req.params.token)]
  )).rows[0];
  if (!inf) return fail(res, 404, "This link is invalid or has been turned off.");
  await refreshTimeStatuses(inf.shop);
  const { rows: codes } = await query(
    `SELECT c.coupon_code AS code, c.status, c.commission_type, c.commission_value,
            cp.name AS campaign, cp.starts_at, cp.ends_at, cp.discount_kind, cp.discount_config,
            count(DISTINCT o.shopify_order_id) FILTER (WHERE o.cancelled_at IS NULL AND upper(o.order_status) <> 'CANCELLED')::int AS orders,
            COALESCE(sum(COALESCE(o.net_sales, o.order_value)) FILTER (WHERE o.cancelled_at IS NULL AND upper(o.order_status) <> 'CANCELLED'), 0) AS revenue,
            COALESCE(sum(CASE WHEN o.id IS NULL OR o.cancelled_at IS NOT NULL OR upper(o.order_status) = 'CANCELLED' THEN 0
                              WHEN c.commission_type = 'percentage' THEN COALESCE(o.net_sales, o.order_value) * c.commission_value / 100
                              WHEN c.commission_type = 'fixed_per_order' THEN c.commission_value ELSE 0 END), 0) AS commission
       FROM influencer_coupons c
       JOIN campaigns cp ON cp.id = c.campaign_id AND cp.status <> 'draft'
       LEFT JOIN influencer_orders o ON o.coupon_id = c.id
      WHERE c.influencer_id = $1 AND c.status NOT IN ('Draft', 'Failed')
      GROUP BY c.id, cp.id ORDER BY cp.starts_at DESC`,
    [inf.id]
  );
  const { rows: recent } = await query(
    `SELECT order_number, order_date, coupon_code, COALESCE(net_sales, order_value) AS sale, cancelled_at, order_status
       FROM influencer_orders WHERE influencer_id = $1 ORDER BY order_date DESC LIMIT 25`,
    [inf.id]
  );
  const offer = (c) => {
    const cfg = c.discount_config || {};
    if (c.discount_kind === "free_shipping") return "Free shipping";
    if (c.discount_kind === "bxgy") return `Buy ${cfg.bxgy?.buyValue}, get ${cfg.bxgy?.getQuantity} ${Number(cfg.bxgy?.getDiscountPercent ?? 100) >= 100 ? "free" : `at ${cfg.bxgy?.getDiscountPercent}% off`}`;
    return cfg.discountMethod === "fixed" ? `${inf.currency || ""} ${cfg.discountValue} off` : `${cfg.discountValue}% off`;
  };
  return res.json({
    success: true,
    influencer: { name: inf.name, handle: inf.handle, platform: inf.platform },
    store: inf.shop_name || inf.shop,
    currency: inf.currency || "INR",
    totals: codes.reduce((t, c) => ({ orders: t.orders + c.orders, revenue: t.revenue + c.revenue, commission: t.commission + c.commission }), { orders: 0, revenue: 0, commission: 0 }),
    codes: codes.map(({ discount_config: _cfg, ...c }) => ({ ...c, offer: offer({ ...c, discount_config: _cfg }) })),
    recentOrders: recent,
  });
}
