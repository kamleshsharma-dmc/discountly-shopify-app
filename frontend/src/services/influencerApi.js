import { shopifyFetch } from "./shopifyFetch";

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
        `API request "${path}" returned ${contentType || "a non-JSON response"}.`
      );

      error.status = res.status;
      throw error;
    }

    data = await res.json();
  }

if (!res.ok) {
    const error = new Error(
        data.message || data.error || "Request failed."
    );

    error.status = res.status;
    error.errors = data.errors || {};

    throw error;
}

  return data;
}

// GET ALL INFLUENCERS
export async function fetchInfluencersApi() {
  const data = await request("influencers");
  return data.influencers || [];
}

// GET SINGLE INFLUENCER
export async function fetchInfluencerByIdApi(id) {
  return request(`influencers/${encodeURIComponent(id)}`);
}

// CREATE INFLUENCER
export async function createInfluencerApi(payload) {
  return request("influencers", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

// UPDATE INFLUENCER
export async function updateInfluencerApi(id, payload) {
  return request(`influencers/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

// UPDATE INFLUENCER STATUS
export async function updateInfluencerStatusApi(id, status) {
  return request(`influencers/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status }),
  });
}
