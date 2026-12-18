import crypto from "node:crypto";
import { query } from "../db/pool.js";

/**
 * Unique code generation.
 *  legacy : PREFIX + naam ke pehle 3 akshar + value   (DIWNEH15 — purana format)
 *  random : PREFIX-7KQ2MX
 *  handle : PREFIX-PRIYASTYLES10 (social handle ya naam se)
 * Collision hone par random tail jodta hai; DB (shop + code unique) aur batch dono check hote hain.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_PATTERN = /^[A-Z0-9_-]{3,60}$/;

const clean = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

function randomPart(len) {
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function makeCode(settings = {}, influencer = {}, valueHint = "") {
  const prefix = clean(settings.prefix).slice(0, 20);
  if (settings.style === "random") {
    const len = Math.min(16, Math.max(4, Number(settings.length) || 6));
    return `${prefix}${prefix ? "-" : ""}${randomPart(len)}`;
  }
  if (settings.style === "handle") {
    const base = clean(influencer.handle || influencer.name).slice(0, 20) || randomPart(5);
    return `${prefix}${prefix ? "-" : ""}${base}${clean(settings.suffix)}`;
  }
  const namePart = clean(influencer.name).replace(/[0-9]/g, "").slice(0, 3) || "INF";
  const valuePart = String(valueHint).replace(".", "P").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return `${prefix || "INFL"}${namePart}${valuePart}`;
}

export async function takenCodes(shop) {
  const { rows } = await query("SELECT coupon_code FROM influencer_coupons WHERE shop = $1", [shop]);
  return new Set(rows.map((r) => r.coupon_code.toUpperCase()));
}

export async function generateCodes(shop, settings, influencers, valueHint, taken = null) {
  const used = taken || (await takenCodes(shop));
  return influencers.map((inf) => {
    let code = makeCode(settings, inf, valueHint);
    for (let i = 0; used.has(code) && i < 25; i += 1) {
      code = settings.style === "random" ? makeCode(settings, inf, valueHint) : `${makeCode(settings, inf, valueHint)}${randomPart(3)}`;
    }
    used.add(code);
    return { influencerId: inf._id || inf.id, influencerName: inf.name, code };
  });
}

/** Admin ke edit kiye codes check karo: format, batch duplicate, DB duplicate */
export async function validateCodes(shop, list, { ignoreCouponIds = [] } = {}) {
  const { rows } = await query(
    "SELECT id, coupon_code FROM influencer_coupons WHERE shop = $1",
    [shop]
  );
  const existing = new Set(rows.filter((r) => !ignoreCouponIds.includes(r.id)).map((r) => r.coupon_code.toUpperCase()));
  const seen = new Set();
  return list.map((item) => {
    const code = String(item.code || "").trim().toUpperCase();
    let error = null;
    if (!CODE_PATTERN.test(code)) error = "Use 3–60 characters: letters, numbers, - or _";
    else if (seen.has(code)) error = "Duplicate code in this list";
    else if (existing.has(code)) error = "Code already exists in this store";
    seen.add(code);
    return { ...item, code, error };
  });
}

export const newPortalToken = () => crypto.randomBytes(24).toString("base64url");
