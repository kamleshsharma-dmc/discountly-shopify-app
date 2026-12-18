import { getAuthToken, setAuthToken, shopifyFetch } from "./shopifyFetch";
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");

function apiUrl(path) {
  if (!API_BASE_URL) {
    throw new Error("VITE_API_BASE_URL is not configured.");
  }
  return `${API_BASE_URL}/api/${path}`;
}

async function request(path, options = {}) {
  const url = apiUrl(path);
  const res = await shopifyFetch(url, {
    ...options,
  });
  let data = {};
  if (res.status !== 204) {
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("json")) {
      const error = new Error(
        `API request "${path}" returned ${contentType || "a non-JSON response"} instead of JSON. Check VITE_API_BASE_URL.`
      );
      error.status = res.status;
      throw error;
    }
    data = await res.json();
  }

  if (!res.ok) {
    const error = new Error(data.error || data.message || "Request failed.");
    error.status = res.status;
    throw error;
  }
  return data;
}

export async function checkAdminSessionApi() {
  if (!getAuthToken()) {
    const error = new Error("");
    error.status = 401;
    throw error;
  }
  return request("auth/session");
}

export async function loginAdminApi(username, password) {
  const data = await request("auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  setAuthToken(data.token);
  return data;
}

export async function logoutAdminApi() {
  try {
    await request("auth/logout", { method: "POST" });
  } finally {
    setAuthToken("");
  }
}

export async function fetchDiscountsApi() {
  const data = await request("discounts");
  return data.discounts || [];
}

export async function fetchDiscountTypesApi() {
  const data = await request("discount-creation/types");
  return data.discountTypes || [];
}

export async function fetchDiscountFormOptionsApi(
  resource,
  { search = "", after = "" } = {}
) {
  const params = new URLSearchParams({ resource });
  if (search) params.set("search", search);
  if (after) params.set("after", after);

  return request(`discount-creation/form-options?${params.toString()}`);
}

export async function bulkDeactivateApi(ids) {
  const data = await request("discounts/bulk-deactivate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  return data.results || [];
}

export async function bulkActivateApi(ids) {
  const data = await request("discounts/bulk-activate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  return data.results || [];
}

export async function fetchActivityLogsApi() {
  const data = await request("activity-log");
  return data.logs || [];
}

export async function fetchDiscountAnalyticsApi() {
  return request("analytics/discounts");
}

export async function fetchDiscountOrdersApi({ after, discountCode } = {}) {
  const params = new URLSearchParams();
  if (after) params.set("after", after);
  if (discountCode) params.set("discountCode", discountCode);

  const query = params.toString();
  return request(`analytics/orders${query ? `?${query}` : ""}`);
}

export async function fetchDiscountOrderProductsApi(orderId, { after } = {}) {
  const params = new URLSearchParams();
  if (after) params.set("after", after);

  const query = params.toString();
  const path = `analytics/orders/${encodeURIComponent(orderId)}/products`;
  return request(`${path}${query ? `?${query}` : ""}`);
}

export async function clearActivityLogsApi() {
  const data = await request("activity-log", { method: "DELETE" });
  return data.logs || [];
}


export async function fetchDashboardDataApi() {
  const [analyticsResponse, discounts] = await Promise.all([
    fetchDiscountAnalyticsApi(),
    fetchDiscountsApi(),
  ]);

  return {
    analytics: analyticsResponse.analytics || [],
    totalOrders: analyticsResponse.totalOrders || 0,
    totalDiscountCodes: analyticsResponse.totalDiscountCodes || 0,
    discounts,
  };
}


export async function createDiscountApi(payload) {
    const discountType =
        payload?.discountType === "DiscountCodeBxgy" ||
        payload?.discountType === "DiscountAutomaticBxgy"
            ? "buy_x_get_y"
            : payload?.discountType;

    return request("discount-creation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            discountType,
            input: payload,
        }),
    });
}