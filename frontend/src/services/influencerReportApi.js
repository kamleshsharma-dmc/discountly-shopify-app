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
        headers: {
            ...(options.body
                ? { "Content-Type": "application/json" }
                : {}),
            ...options.headers,
        },
    });

    let data = {};

    if (res.status !== 204) {
        const contentType = res.headers.get("content-type") || "";

        if (!contentType.includes("json")) {
            const error = new Error(
                `API request "${path}" returned ${
                    contentType || "a non-JSON response"
                }.`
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
        error.conflicts = data.conflicts || [];

        throw error;
    }

    return data;
}

// ========================================
// GET INFLUENCER REPORT SUMMARY
// ========================================

export async function fetchInfluencerReportSummaryApi() {
    return request("influencer-reports/summary");
}

// ========================================
// GET ALL INFLUENCERS SALES REPORT
// ========================================

export async function fetchInfluencerSalesReportApi() {
    return request("influencer-reports/sales");
}

// ========================================
// GET INDIVIDUAL INFLUENCER REPORT
// ========================================

export async function fetchIndividualInfluencerReportApi(id) {
    if (!id) {
        throw new Error("Influencer ID is required.");
    }

    return request(
        `influencer-reports/${encodeURIComponent(id)}`
    );
}
