import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { runWithShop } from "../lib/tenantContext.js";
import { getPrivateAppConfig } from "../lib/shopifyConfig.js";

/**
 * Private app login: .env ke ADMIN_USER / ADMIN_PASSWORD se.
 * Login par ek signed token milta hai jo frontend `Authorization: Bearer <token>` mein bhejta hai.
 * Token stateless hai (server restart par logout nahi hota). ADMIN_PASSWORD ya JWT_SECRET
 * badalte hi purane saare tokens apne aap invalid ho jaate hain.
 */

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

// Galat password par brute-force rokne ke liye (per IP)
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const failedAttempts = new Map(); // ip -> { count, lockedUntil }

function hashValue(value) {
  return createHash("sha256").update(value).digest();
}

function valuesMatch(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") return false;
  return timingSafeEqual(hashValue(provided), hashValue(expected));
}

function getCredentials() {
  return {
    username: process.env.ADMIN_USER,
    password: process.env.ADMIN_PASSWORD,
  };
}

function signingKey() {
  const { password } = getCredentials();
  return `${process.env.JWT_SECRET || ""}:${password || ""}`;
}

function sign(data) {
  return createHmac("sha256", signingKey()).update(data).digest("base64url");
}

function createToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + SESSION_DURATION_MS })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token) {
  const [payload, signature] = String(token || "").split(".");
  if (!payload || !signature) return null;

  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.exp !== "number" || data.exp <= Date.now()) return null;
    if (data.u !== getCredentials().username) return null;
    return data;
  } catch {
    return null;
  }
}

function readBearerToken(req) {
  const match = (req.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : "";
}

export function loginAdmin(req, res) {
  res.setHeader("Cache-Control", "no-store");

  const { username: expectedUsername, password: expectedPassword } = getCredentials();
  if (!expectedUsername || !expectedPassword) {
    return res.status(503).json({ error: "Admin login is not configured on the server." });
  }

  const ip = req.ip || "unknown";
  const attempt = failedAttempts.get(ip);
  if (attempt?.lockedUntil > Date.now()) {
    const minutes = Math.ceil((attempt.lockedUntil - Date.now()) / 60000);
    return res.status(429).json({ error: `Too many failed attempts. Try again in ${minutes} minute(s).` });
  }

  const { username, password } = req.body || {};
  const usernameMatches = valuesMatch(username, expectedUsername);
  const passwordMatches = valuesMatch(password, expectedPassword);
  if (!usernameMatches || !passwordMatches) {
    const count = (attempt?.count || 0) + 1;
    failedAttempts.set(ip, {
      count: count >= MAX_FAILED_ATTEMPTS ? 0 : count,
      lockedUntil: count >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0,
    });
    return res.status(401).json({ error: "Invalid username or password." });
  }

  failedAttempts.delete(ip);
  return res.json({
    authenticated: true,
    username,
    token: createToken(username),
    expiresIn: SESSION_DURATION_MS / 1000,
  });
}

export function getAdminSession(req, res) {
  res.setHeader("Cache-Control", "no-store");
  return res.json({ authenticated: true, username: req.adminUsername, shop: req.shop });
}

// Token stateless hai, isliye logout frontend par token hata kar hota hai
export function logoutAdmin(req, res) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(204).end();
}

/**
 * Har protected API par chalta hai: token verify karke request ko
 * private app ke store (SHOPIFY_STORE) ke context mein chalata hai.
 */
export function requireAdminSession(req, res, next) {
  res.setHeader("Cache-Control", "no-store");

  const session = verifyToken(readBearerToken(req));
  if (!session) {
    return res.status(401).json({ error: "Authentication required. Please log in." });
  }

  const { shop } = getPrivateAppConfig();
  req.adminUsername = session.u;
  req.shop = shop;
  req.shopifyUserId = `admin:${session.u}`;

  return runWithShop(shop, () => next());
}
