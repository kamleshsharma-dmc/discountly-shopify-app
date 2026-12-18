import express from "express";
import { getCampaign, getCampaigns, patchCampaign, postCampaign } from "../controllers/campaignController.js";

const router = express.Router();
router.get("/", getCampaigns);
router.post("/", postCampaign);
router.get("/:id", getCampaign);
router.patch("/:id", patchCampaign);
export default router;
