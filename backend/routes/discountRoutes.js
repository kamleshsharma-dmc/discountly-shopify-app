import { Router } from "express";
import { requireRole } from "../middleware/roles.js";
import {
  listDiscounts,
  bulkDeactivateDiscounts,
  bulkActivateDiscounts,
  getActivityLog,
  deleteActivityLog,
} from "../controllers/discountController.js";

const router = Router();

router.get("/discounts", listDiscounts);
router.post("/discounts/bulk-deactivate", requireRole("admin"), bulkDeactivateDiscounts);
router.post("/discounts/bulk-activate", requireRole("admin"), bulkActivateDiscounts);
router.get("/activity-log", getActivityLog);
router.delete("/activity-log", requireRole("admin"), deleteActivityLog);

export default router;