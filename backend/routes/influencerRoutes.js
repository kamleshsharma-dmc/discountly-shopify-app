
import express from "express";

import {
  createInfluencer,
  getAllInfluencers,
  getInfluencerById,
  updateInfluencer,
  updateInfluencerStatus,
   getInfluencerOrders,
} from "../controllers/influencerController.js";

const router = express.Router();

router.post("/", createInfluencer);

router.get("/", getAllInfluencers);

router.get("/:id", getInfluencerById);

router.put("/:id", updateInfluencer);

router.patch("/:id/status", updateInfluencerStatus);
router.get("/:id/orders", getInfluencerOrders);

export default router;
