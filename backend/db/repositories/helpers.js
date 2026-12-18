import { requireCurrentShop } from "../../lib/tenantContext.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// MongoDB ObjectId.isValid ki jagah
export function isValidId(id) {
  return typeof id === "string" && UUID_RE.test(id.trim());
}

// Har query current request ke store par scoped
export function currentShop() {
  return requireCurrentShop();
}

// Frontend pehle MongoDB documents (_id, camelCase) paata tha —
// wahi shape banaye rakhte hain taaki React code na badalna pade.
export function mapInfluencer(row) {
  if (!row) return null;
  return {
    _id: row.id,
    name: row.name,
    email: row.email,
    contactNumber: row.contact_number,
    status: row.status,
    platform: row.platform || "",
    handle: row.handle || "",
    profileUrl: row.profile_url || "",
    notes: row.notes || "",
    avatar: row.avatar || "",
    portalEnabled: Boolean(row.portal_enabled),
    portalToken: row.portal_enabled ? row.portal_token : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// "populate" jaisa: influencer_* prefixed columns se nested object
export function mapJoinedInfluencer(row) {
  if (!row.inf_id) return null;
  return {
    _id: row.inf_id,
    name: row.inf_name,
    email: row.inf_email,
    contactNumber: row.inf_contact_number,
    status: row.inf_status,
  };
}

export const JOIN_INFLUENCER_COLUMNS = `
  i.id AS inf_id, i.name AS inf_name, i.email AS inf_email,
  i.contact_number AS inf_contact_number, i.status AS inf_status`;
