
import { Fragment, useEffect, useMemo, useState } from "react";
import {
    ChevronDown,
    Pencil,
    RefreshCw,
    Search,
} from "lucide-react";

import { fetchAllInfluencerCouponsApi } from "../../services/influencerCouponApi";

export default function CampaignList({
    refreshKey = 0,
    initialExpandedCampaignId = "",
    onEditCampaign,
    editingCampaignId = "",
}) {
    const [coupons, setCoupons] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [expandedCampaignId, setExpandedCampaignId] = useState(
        initialExpandedCampaignId
    );
    const [manualRefreshKey, setManualRefreshKey] = useState(0);

    useEffect(() => {
        let cancelled = false;

        async function loadCoupons() {
            setLoading(true);
            setError("");

            try {
                const data = await fetchAllInfluencerCouponsApi();

                if (!cancelled) {
                    setCoupons(data);
                }
            } catch (loadError) {
                if (!cancelled) {
                    setError(
                        loadError.message || "Unable to load campaigns."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        loadCoupons();

        return () => {
            cancelled = true;
        };
    }, [refreshKey, manualRefreshKey]);

    const campaigns = useMemo(() => {
        const grouped = new Map();

        coupons.forEach((coupon) => {
            const name = String(coupon.campaignName || "").trim();

            if (!name) return;

            const id = String(
                coupon.shopifyDiscountId || `campaign:${name}`
            );

            if (!grouped.has(id)) {
                grouped.set(id, {
                    id,
                    name,
                    coupons: [],
                    createdAt: coupon.createdAt || "",
                });
            }

            const campaign = grouped.get(id);

            campaign.coupons.push(coupon);

            if (
                coupon.createdAt &&
                (
                    !campaign.createdAt ||
                    new Date(coupon.createdAt) >
                    new Date(campaign.createdAt)
                )
            ) {
                campaign.createdAt = coupon.createdAt;
            }
        });

        return [...grouped.values()].sort(
            (left, right) =>
                new Date(right.createdAt || 0) -
                new Date(left.createdAt || 0)
        );
    }, [coupons]);

    const filteredCampaigns = useMemo(() => {
        const query = search.trim().toLowerCase();

        if (!query) return campaigns;

        return campaigns.filter((campaign) =>
            campaign.name.toLowerCase().includes(query) ||
            campaign.coupons.some((coupon) =>
                [
                    coupon.influencerId?.name,
                    coupon.influencerName,
                    coupon.couponCode,
                ]
                    .filter(Boolean)
                    .some((value) =>
                        String(value).toLowerCase().includes(query)
                    )
            )
        );
    }, [campaigns, search]);

    return (
        <section
            className="discount-campaigns col-12"
            aria-labelledby="discount-campaigns-title"
        >
            <div className="discount-campaigns-header">
                <div>
                    <h3 id="discount-campaigns-title">
                        Campaigns
                    </h3>

                    <p>
                        {campaigns.length} campaign
                        {campaigns.length === 1 ? "" : "s"}
                    </p>
                </div>

                <div className="discount-campaign-actions">
                    <label className="discount-campaign-search">
                        <Search size={14} aria-hidden="true" />

                        <input
                            type="search"
                            value={search}
                            onChange={(event) =>
                                setSearch(event.target.value)
                            }
                            placeholder="Search campaigns, influencers, codes"
                            aria-label="Search campaigns, influencers, and coupon codes"
                        />
                    </label>

                    <button
                        className="discount-campaign-refresh"
                        type="button"
                        onClick={() =>
                            setManualRefreshKey((current) => current + 1)
                        }
                        disabled={loading}
                        aria-label="Refresh campaigns"
                    >
                        <RefreshCw size={14} />
                        Refresh
                    </button>
                </div>
            </div>

            {error ? (
                <p
                    className="discount-campaign-message error"
                    role="alert"
                >
                    {error}
                </p>
            ) : loading && campaigns.length === 0 ? (
                <p className="discount-campaign-message">
                    Loading campaigns...
                </p>
            ) : campaigns.length === 0 ? (
                <p className="discount-campaign-message">
                    No campaigns created yet.
                </p>
            ) : filteredCampaigns.length === 0 ? (
                <p className="discount-campaign-message">
                    No matching campaigns or codes.
                </p>
            ) : (
                <div className="discount-campaign-table-wrap">
                    <table className="discount-campaign-table">
                        <thead>
                            <tr>
                                <th scope="col">Campaign</th>
                                <th scope="col">Influencers</th>
                                <th scope="col">Created</th>
                            </tr>
                        </thead>

                        <tbody>
                            {filteredCampaigns.map((campaign, index) => {
                                const expanded =
                                    expandedCampaignId === campaign.id;

                                const detailsId =
                                    `discount-campaign-details-${index}`;

                                return (
                                    <Fragment key={campaign.id}>
                                        <tr>
                                            <td>
                                                <div className="discount-campaign-row-actions">
                                                    <button
                                                        className="discount-campaign-toggle"
                                                        type="button"
                                                        aria-expanded={expanded}
                                                        aria-controls={detailsId}
                                                        onClick={() =>
                                                            setExpandedCampaignId(
                                                                expanded
                                                                    ? ""
                                                                    : campaign.id
                                                            )
                                                        }
                                                    >
                                                        <span>
                                                            {campaign.name}
                                                        </span>

                                                        <ChevronDown
                                                            className={
                                                                expanded
                                                                    ? "is-expanded"
                                                                    : ""
                                                            }
                                                            size={16}
                                                            aria-hidden="true"
                                                        />
                                                    </button>

                                                    {onEditCampaign &&
                                                        !campaign.id.startsWith("campaign:") && (
                                                            <button
                                                                className="discount-campaign-edit"
                                                                type="button"
                                                                onClick={() =>
                                                                    onEditCampaign(campaign)
                                                                }
                                                                disabled={Boolean(editingCampaignId)}
                                                                aria-label="Edit campaign"
                                                            >
                                                                <Pencil
                                                                    size={13}
                                                                    aria-hidden="true"
                                                                />

                                                                {editingCampaignId === campaign.id
                                                                    ? "Loading..."
                                                                    : "Edit"}
                                                            </button>
                                                        )}
                                                </div>
                                            </td>

                                            <td>
                                                {campaign.coupons.length}
                                            </td>

                                            <td>
                                                {campaign.createdAt
                                                    ? new Date(
                                                        campaign.createdAt
                                                    ).toLocaleDateString()
                                                    : "-"}
                                            </td>
                                        </tr>

                                        <tr
                                            id={detailsId}
                                            hidden={!expanded}
                                        >
                                            <td
                                                colSpan={3}
                                                className="discount-campaign-detail-cell"
                                            >
                                                <table className="discount-coupon-table">
                                                    <thead>
                                                        <tr>
                                                            <th scope="col">
                                                                Influencer
                                                            </th>
                                                            <th scope="col">
                                                                Coupon code
                                                            </th>
                                                            <th scope="col">
                                                                Used
                                                            </th>
                                                        </tr>
                                                    </thead>

                                                    <tbody>
                                                        {campaign.coupons.map(
                                                            (coupon) => (
                                                                <tr
                                                                    key={
                                                                        coupon._id ||
                                                                        coupon.couponCode
                                                                    }
                                                                >
                                                                    <td>
                                                                        {coupon.influencerId?.name ||
                                                                            coupon.influencerName ||
                                                                            "Influencer"}
                                                                    </td>

                                                                    <td>
                                                                        <code>
                                                                            {coupon.couponCode}
                                                                        </code>
                                                                    </td>

                                                                    <td>
                                                                        {coupon.usedCount ?? 0}
                                                                    </td>
                                                                </tr>
                                                            )
                                                        )}
                                                    </tbody>
                                                </table>
                                            </td>
                                        </tr>
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
