import { Router } from "express";

const router = Router();

// requireShopifySession ke baad chalta hai: frontend isse check karta hai ki store connected hai
router.get("/session", (req, res) => {
  res.json({ authenticated: true, shop: req.shop });
});

export default router;
