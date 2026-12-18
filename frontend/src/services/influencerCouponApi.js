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
            ...(options.body ? { "Content-Type": "application/json" } : {}),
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


// GET ALL INFLUENCER COUPONS
export async function fetchAllInfluencerCouponsApi() {
    const data = await request("influencer-coupons");

    return data.coupons || [];
}


// GET COUPONS BY INFLUENCER ID
export async function fetchInfluencerCouponsApi(influencerId) {
    const data = await request(
        `influencer-coupons/${encodeURIComponent(influencerId)}`
    );

    return data.coupons || [];
}


// CREATE INFLUENCER COUPON
export async function createInfluencerCouponApi(payload) {
    return request("influencer-coupons", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

export async function createInfluencerCampaignCouponsApi(payload) {
    return request("influencer-coupons/campaign", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

export async function fetchInfluencerCampaignApi(shopifyDiscountId) {
    const data = await request(
        `influencer-coupons/campaign/${encodeURIComponent(shopifyDiscountId)}`
    );

    return data.campaign;
}


// GET ALL INFLUENCERS
export async function fetchInfluencersApi() {
    const data = await request("influencers");

    return data.influencers || [];
}


// GET ALL EXISTING DISCOUNT ASSIGNMENTS
export async function fetchAllDiscountAssignmentsApi() {
    const data = await request("influencer-coupons/assignments");

    return data.assignments || [];
}


// ASSIGN / UNASSIGN SHOPIFY DISCOUNTS TO INFLUENCER
export async function assignInfluencerCouponsApi(
    influencerId,
    discounts
) {
    if (!influencerId) {
        throw new Error("Influencer ID is required.");
    }

    if (!Array.isArray(discounts)) {
        throw new Error("Discounts must be an array.");
    }

    return request(
        `influencer-coupons/influencer/${encodeURIComponent(influencerId)}/assign`,
        {
            method: "PUT",
            body: JSON.stringify({
                discounts,
            }),
        }
    );
}
