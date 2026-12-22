// Social platforms: Add influencer form ka dropdown aur Excel import dono yahi list use karte hain
export const PLATFORMS = ["Instagram", "YouTube", "Facebook", "X / Twitter", "Snapchat", "Moj / Josh", "Blog", "Other"];

const ALIASES = { twitter: "X / Twitter", x: "X / Twitter", yt: "YouTube", ig: "Instagram", insta: "Instagram", fb: "Facebook", moj: "Moj / Josh", josh: "Moj / Josh" };
const key = (v) => String(v || "").toLowerCase().replace(/[^a-z]/g, "");

/** File mein likha platform ("instagram", "IG", "twitter") form ke naam par map karo; anjaan value waise hi rahe */
export function normalizePlatform(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const k = key(raw);
  return PLATFORMS.find((p) => key(p) === k) || ALIASES[k] || raw;
}
