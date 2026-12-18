import { shopifyFetch } from "./shopifyFetch";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");

function apiUrl(path) {
  if (!API_BASE_URL) {
    throw new Error("VITE_API_BASE_URL is not configured.");
  }

  return `${API_BASE_URL}/api/${path}`;
}

async function request(path, options = {}) {
  const response = await shopifyFetch(apiUrl(path), {
    ...options,
  });

  let data = {};

  if (response.status !== 204) {
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
      throw new Error(
        `API request "${path}" returned an invalid response.`
      );
    }

    data = await response.json();
  }

  if (!response.ok || data.success === false) {
    const error = new Error(
      data.message || data.error || "Request failed."
    );

    error.status = response.status;
    throw error;
  }

  return data;
}

export async function fetchCollectionsApi() {
  const data = await request("collections");

  return data.collections || [];
}
