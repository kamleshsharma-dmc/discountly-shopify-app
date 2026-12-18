import express from "express";
import {
  startAuth,
  authCallback,
  sendMailNow,
} from "../controllers/inventoryController.js";

const router = express.Router();

router.get("/auth", startAuth);
router.get("/auth/callback", authCallback);
router.post("/send-mail", sendMailNow);

export default router;