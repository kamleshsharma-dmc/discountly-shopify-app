import { Router } from "express";
import {
  getAdminSession,
  loginAdmin,
  logoutAdmin,
  requireAdminSession,
} from "../middleware/adminAuth.js";

const router = Router();

// .env ke ADMIN_USER / ADMIN_PASSWORD se login
router.post("/login", loginAdmin);

// Frontend isse check karta hai ki login token abhi valid hai
router.get("/session", requireAdminSession, getAdminSession);

router.post("/logout", logoutAdmin);

export default router;
