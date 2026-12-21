import "dotenv/config";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/authRoutes.js";
import discountRoutes from "./routes/discountRoutes.js";
import { requireShopifySession } from "./middleware/shopifySession.js";
import { connectDB } from "./db/pool.js";
import { runMigrations } from "./db/migrate.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import createDiscountRoutes from "./routes/createDiscountRoutes.js";
import influencerRoutes from "./routes/influencerRoutes.js";
import influencerCouponRoutes from "./routes/influencerCouponRoutes.js";
import shopifyWebhookRoutes from "./routes/shopifyWebhookRoutes.js";
import influencerReportRoutes from "./routes/influencerReportRoutes.js";
import collectionRoutes from "./routes/collectionRoutes.js";
import { assertShopifyConfig } from "./lib/shopifyConfig.js";
import { loadStaff, requireWriteAccess } from "./middleware/roles.js";
import { startJobWorker } from "./services/jobService.js";
import { startOrderSync } from "./services/orderSyncService.js";
import {
  campaignRouter,
  codeRouter,
  jobRouter,
  reportRouter,
  adminRouter,
  influencerExtraRouter,
  portalRouter,
} from "./routes/platformRoutes.js";

const app = express();
// Render / ngrok proxy ke peeche asli client IP (login lockout ke liye)
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;

const allowedOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      const isLocalOrigin =
        process.env.NODE_ENV !== "production" &&
        /^https?:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin || "");

      if (!origin || allowedOrigins.includes(origin) || isLocalOrigin) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS: " + origin));
      }
    },
    allowedHeaders: ["Content-Type", "Authorization"],
    exposedHeaders: ["X-Shopify-Retry-Invalid-Session-Request"],
  })
);

// Webhooks: raw body + HMAC (session token nahi lagta)
app.use("/api/webhooks/shopify", shopifyWebhookRoutes);

// Influencer profile photo (data URL) ke liye thodi badi limit
app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

// Render health check path: /health
app.get("/health", (req, res) => res.json({ ok: true }));

// Influencer portal: public, token-based (Shopify session nahi chahiye)
app.use("/api/portal", portalRouter);

// Neeche ke saare routes Shopify session token (App Bridge) se protected hain.
// requireShopifySession req.shop set karta hai aur har DB query / Shopify call
// apne aap usi store par scope hoti hai. loadStaff staff ka role laata hai.
app.use("/api", requireShopifySession, loadStaff);
app.use("/api/auth", authRoutes);

// Campaign platform (blueprint): campaigns -> influencers -> codes -> performance
app.use("/api/campaigns", campaignRouter);
app.use("/api/codes", codeRouter);
app.use("/api/jobs", jobRouter);
app.use("/api/reports", reportRouter);
app.use("/api/platform", adminRouter);
app.use("/api/influencers", influencerExtraRouter);

app.use("/api/analytics", analyticsRoutes);
app.use("/api/influencers", requireWriteAccess, influencerRoutes);
app.use("/api/influencer-coupons", requireWriteAccess, influencerCouponRoutes);
app.use("/api/discount-creation", requireWriteAccess, createDiscountRoutes);
app.use("/api/influencer-reports", influencerReportRoutes);
app.use("/api/collections", collectionRoutes);
app.use("/api", discountRoutes);

// Common error handler
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  return res.status(err.status || 500).json({ error: err.message || "Server error" });
});

async function startServer() {
  try {
    assertShopifyConfig();
    await connectDB();
    // Naye tables / columns apne aap ban jaate hain (pehle se bane hon to skip)
    await runMigrations();

    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });

    // Bulk jobs ka background worker (cron nahi — job bante hi chalta hai)
    startJobWorker();

    // Coupon wale orders Shopify se apne aap sync (webhook na pahunche tab bhi)
    startOrderSync();
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
}

startServer();
