import { useCallback, useEffect, useState } from "react";
import { shopifyFetch } from "./shopifyFetch";

// Campaign platform APIs (campaigns, codes, jobs, reports, audit, settings, templates)
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");

function apiUrl(path) {
  if (!API_BASE_URL) throw new Error("VITE_API_BASE_URL is not configured.");
  return `${API_BASE_URL}/api/${path.replace(/^\//, "")}`;
}

export async function api(path, { method = "GET", body } = {}) {
  const res = await shopifyFetch(apiUrl(path), {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const type = res.headers.get("content-type") || "";
  const data = type.includes("json") ? await res.json() : {};
  if (!res.ok) {
    const error = new Error(data.message || data.error || `Request failed (${res.status})`);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

/** CSV download (auth header chahiye, isliye blob) */
export async function download(path, filename) {
  const res = await shopifyFetch(apiUrl(path));
  if (!res.ok) throw new Error("Export failed.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function qs(params = {}) {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Simple data hook: { data, loading, error, reload } */
export function useApi(path) {
  const [state, setState] = useState({ data: null, loading: Boolean(path), error: "" });
  const load = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      setState({ data: await api(path), loading: false, error: "" });
    } catch (error) {
      setState({ data: null, loading: false, error: error.message });
    }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

export const platformApi = {
  me: () => api("platform/me"),
  dashboard: (f) => api(`reports/dashboard${qs(f)}`),
  report: (kind, f) => api(`reports/${kind}${qs(f)}`),
  importOrders: (since) => api("reports/import-orders", { method: "POST", body: { since } }),

  campaigns: (f) => api(`campaigns${qs(f)}`),
  campaign: (id) => api(`campaigns/${id}`),
  createCampaign: (body) => api("campaigns", { method: "POST", body }),
  updateCampaign: (id, body) => api(`campaigns/${id}`, { method: "PUT", body }),
  deleteCampaign: (id) => api(`campaigns/${id}`, { method: "DELETE" }),
  campaignAction: (id, action, body = {}) => api(`campaigns/${id}/${action}`, { method: "POST", body }),
  addInfluencers: (id, influencers) => api(`campaigns/${id}/influencers`, { method: "POST", body: { influencers } }),
  setCommission: (id, couponId, body) => api(`campaigns/${id}/codes/${couponId}/commission`, { method: "PUT", body }),
  removeDraftCode: (id, couponId) => api(`campaigns/${id}/codes/${couponId}`, { method: "DELETE" }),

  codes: (f) => api(`codes${qs(f)}`),
  code: (id) => api(`codes/${id}`),
  previewCodes: (body) => api("codes/preview", { method: "POST", body }),
  validateCodes: (codes) => api("codes/validate", { method: "POST", body: { codes } }),
  renameCode: (id, code) => api(`codes/${id}`, { method: "PUT", body: { code } }),
  bulkCodes: (body) => api("codes/bulk", { method: "POST", body }),
  codeAction: (id, action) => api(`codes/${id}/action`, { method: "POST", body: { action } }),

  job: (id) => api(`jobs/${id}`),
  retryJob: (id) => api(`jobs/${id}/retry`, { method: "POST" }),
  cancelJob: (id) => api(`jobs/${id}/cancel`, { method: "POST" }),

  audit: (f) => api(`platform/audit-logs${qs(f)}`),
  notificationsRead: (id) => api(id ? `platform/notifications/${id}/read` : "platform/notifications/read", { method: "POST" }),
  templates: () => api("platform/templates"),
  template: (id) => api(`platform/templates/${id}`),
  createTemplate: (body) => api("platform/templates", { method: "POST", body }),
  deleteTemplate: (id) => api(`platform/templates/${id}`, { method: "DELETE" }),
  settings: () => api("platform/settings"),
  saveSettings: (settings) => api("platform/settings", { method: "PUT", body: { settings } }),
  updateUser: (id, body) => api(`platform/settings/users/${id}`, { method: "PUT", body }),

  influencers: () => api("influencers"),
  influencerProfile: (id) => api(`influencers/${id}/profile`),
  importInfluencers: (body) => api("influencers/import", { method: "POST", body }),
  setPortal: (id, body) => api(`influencers/${id}/portal`, { method: "POST", body }),
  formOptions: (resource, search = "") => api(`discount-creation/form-options${qs({ resource, search })}`),
  collections: () => api("collections"),
};
