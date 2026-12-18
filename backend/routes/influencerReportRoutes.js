
import express from "express";

import {
    getInfluencerReportSummary,
    getInfluencerSalesReport,
    getIndividualInfluencerReport,
} from "../controllers/influencerReportController.js";

const router = express.Router();

// Overall dashboard summary
router.get("/summary", getInfluencerReportSummary);

// All influencers sales report
router.get("/sales", getInfluencerSalesReport);

// Individual influencer report
router.get("/:id", getIndividualInfluencerReport);

export default router;
