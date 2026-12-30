import express from "express";
import { requireRole } from "../middleware/roles.js";
import {
  listCampaigns, getCampaignDetail, createCampaign, updateCampaign, launchCampaign, pauseCampaign, resumeCampaign,
  completeCampaign, duplicateCampaign, saveAsTemplate, deleteCampaign, addInfluencersToCampaign,
  updateCodeCommission, removeDraftCode, bulkCampaignAction,
} from "../controllers/campaignController.js";
import {
  listCodes, exportCodes, getCode, previewCodes, validateCodeList, renameCode, bulkCodeAction, singleCodeAction,
  listJobs, getJob, retryJobHandler, cancelJobHandler,
} from "../controllers/codeController.js";
import {
  campaignDashboard, report, importOrders, auditLogs, listNotifications, markNotificationsRead,
  listTemplates, getTemplate, createTemplate, deleteTemplate, getSettings, updateSettings, updateUser,
  setPortalAccess, portalData,
} from "../controllers/platformController.js";
import {
  getInfluencerProfile, exportInfluencers, importInfluencers,
} from "../controllers/influencerPlatformController.js";

// Express 5 async errors ko apne aap error handler tak bhejta hai.

// ---------- /api/campaigns ----------
export const campaignRouter = express.Router();
campaignRouter.get("/", listCampaigns);
campaignRouter.post("/", requireRole("manager"), createCampaign);
campaignRouter.post("/bulk", requireRole("admin"), bulkCampaignAction);
campaignRouter.get("/:id", getCampaignDetail);
campaignRouter.put("/:id", requireRole("manager"), updateCampaign);
campaignRouter.delete("/:id", requireRole("admin"), deleteCampaign);
campaignRouter.post("/:id/launch", requireRole("manager"), launchCampaign);
campaignRouter.post("/:id/pause", requireRole("admin"), pauseCampaign);
campaignRouter.post("/:id/resume", requireRole("admin"), resumeCampaign);
campaignRouter.post("/:id/complete", requireRole("admin"), completeCampaign);
campaignRouter.post("/:id/duplicate", requireRole("manager"), duplicateCampaign);
campaignRouter.post("/:id/save-template", requireRole("manager"), saveAsTemplate);
campaignRouter.post("/:id/influencers", requireRole("manager"), addInfluencersToCampaign);
campaignRouter.put("/:id/codes/:couponId/commission", requireRole("manager"), updateCodeCommission);
campaignRouter.delete("/:id/codes/:couponId", requireRole("manager"), removeDraftCode);

// ---------- /api/codes ----------
export const codeRouter = express.Router();
codeRouter.get("/", listCodes);
codeRouter.get("/export", exportCodes);
codeRouter.post("/preview", previewCodes);
codeRouter.post("/validate", validateCodeList);
codeRouter.post("/bulk", requireRole("admin"), bulkCodeAction);
codeRouter.get("/:id", getCode);
codeRouter.put("/:id", requireRole("manager"), renameCode);
codeRouter.post("/:id/action", requireRole("manager"), singleCodeAction);

// ---------- /api/jobs ----------
export const jobRouter = express.Router();
jobRouter.get("/", listJobs);
jobRouter.get("/:id", getJob);
jobRouter.post("/:id/retry", requireRole("manager"), retryJobHandler);
jobRouter.post("/:id/cancel", requireRole("admin"), cancelJobHandler);

// ---------- /api/reports ----------
export const reportRouter = express.Router();
reportRouter.get("/dashboard", campaignDashboard);
reportRouter.post("/import-orders", requireRole("admin"), importOrders);
reportRouter.get("/:kind", report);

// ---------- misc ----------
export const adminRouter = express.Router();
adminRouter.get("/me", async (req, res) => {
  const { query } = await import("../db/pool.js");
  const shop = (await query("SELECT currency, shop_name FROM shops WHERE shop = $1", [req.shop])).rows[0] || {};
  res.json({ success: true, shop: req.shop, shopName: shop.shop_name, currency: shop.currency || "INR", staff: { ...req.staff, currency: shop.currency || "INR" } });
});
adminRouter.get("/audit-logs", auditLogs);
adminRouter.get("/notifications", listNotifications);
adminRouter.post("/notifications/read", markNotificationsRead);
adminRouter.post("/notifications/:id/read", markNotificationsRead);
adminRouter.get("/templates", listTemplates);
adminRouter.get("/templates/:id", getTemplate);
adminRouter.post("/templates", requireRole("manager"), createTemplate);
adminRouter.delete("/templates/:id", requireRole("manager"), deleteTemplate);
adminRouter.get("/settings", getSettings);
adminRouter.put("/settings", requireRole("admin"), updateSettings);
adminRouter.put("/settings/users/:id", requireRole("admin"), updateUser);

// ---------- /api/influencers (extra; existing influencerRoutes se pehle mount) ----------
export const influencerExtraRouter = express.Router();
influencerExtraRouter.get("/export", exportInfluencers);
influencerExtraRouter.post("/import", requireRole("manager"), importInfluencers);
influencerExtraRouter.get("/:id/profile", getInfluencerProfile);
influencerExtraRouter.post("/:id/portal", requireRole("admin"), setPortalAccess);

// ---------- /api/portal (public, token based) ----------
export const portalRouter = express.Router();
portalRouter.get("/:token", portalData);
