import { useEffect, useState } from "react";
import { fetchInfluencerCouponsApi } from "../../services/influencerCouponApi";
import FeedbackMessage from "../common/FeedbackMessage";
import "./InfluencerList.css";

const getInfluencerId = (influencer) => {
    const id = influencer?._id || influencer?.id || "";
    return String(id).trim();
};

const formatDate = (date) => {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    }).replaceAll("/", "-");
};

export default function InfluencerDetails({ influencer, onBack }) {
    const influencerId = getInfluencerId(influencer);

    const [coupons, setCoupons] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let isMounted = true;

        const loadCoupons = async () => {
            if (!influencerId) {
                setCoupons([]);
                return;
            }

            try {
                setLoading(true);
                setError("");

                const data = await fetchInfluencerCouponsApi(influencerId);

                if (isMounted) {
                    setCoupons(Array.isArray(data) ? data : []);
                }
            } catch (err) {
                console.error("Load Influencer Coupons Error:", err);

                if (isMounted) {
                    setError(err.message || "Failed to load influencer coupons.");
                    setCoupons([]);
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        loadCoupons();

        return () => {
            isMounted = false;
        };
    }, [influencerId]);

    if (!influencer) {
        return (
            <div className="influencer-details-page">
                <p>Influencer details not found.</p>
                <button type="button" onClick={onBack}>
                    Back
                </button>
            </div>
        );
    }

    return (
        <div className="influencer-details-page">

            {/* HEADER */}
            <div className="influencer-details-header">
                <div>
                    <h2>Influencer Details</h2>
                    <p>
                        View influencer information and assigned coupon details.
                    </p>
                </div>

                <button
                    type="button"
                    className="influencer-back-btn"
                    onClick={onBack}
                >
                    ← Back to Influencers
                </button>
            </div>

            <FeedbackMessage
                type="error"
                message={error}
                onDismiss={() => setError("")}
            />

            {/* BASIC INFORMATION */}
            <div className="influencer-info-card">
                <div className="influencer-info-heading">
                    <h3>Basic Information</h3>

                    <span
                        className={`influencer-status ${
                            influencer.status === "Active" ? "active" : "inactive"
                        }`}
                    >
                        {influencer.status || "Inactive"}
                    </span>
                </div>

                <div className="influencer-info-grid">
                    <div className="influencer-info-item">
                        <label>Influencer Name</label>
                        <strong>
                            {influencer.name || influencer.fullName || "-"}
                        </strong>
                    </div>

                    <div className="influencer-info-item">
                        <label>Email Address</label>
                        <strong>{influencer.email || "-"}</strong>
                    </div>

                    <div className="influencer-info-item">
                        <label>Contact Number</label>
                        <strong>{influencer.contactNumber || "-"}</strong>
                    </div>

                    <div className="influencer-info-item">
                        <label>Created Date</label>
                        <strong>{formatDate(influencer.createdAt)}</strong>
                    </div>
                </div>
            </div>

            {/* COUPON DETAILS */}
            <div className="influencer-assignment-card">
                <div className="influencer-assignment-header">
                    <div>
                        <h3>Coupon Details</h3>
                        <p>
                            View all coupon codes assigned to this influencer.
                        </p>
                    </div>

                    <span className="selected-coupon-count">
                        {coupons.length} Coupons
                    </span>
                </div>

                <div className="influencer-coupon-table-wrapper">
                    {loading ? (
                        <div className="influencer-coupon-message">
                            Loading coupon details...
                        </div>
                    ) : coupons.length === 0 ? (
                        <div className="influencer-coupon-message">
                            No coupons found for this influencer.
                        </div>
                    ) : (
                        <table className="influencer-coupon-table">
                            <thead>
                                <tr>
                                    <th>Sr. No.</th>
                                    <th>Coupon Code</th>
                                    <th>Discount</th>
                                    <th>Used</th>
                                    <th>Status</th>
                                    <th>Created Date</th>
                                </tr>
                            </thead>

                            <tbody>
                                {coupons.map((coupon, index) => (
                                    <tr key={coupon._id || coupon.couponCode}>
                                        <td>{index + 1}</td>

                                        <td>
                                            <strong className="coupon-code">
                                                {coupon.couponCode || "-"}
                                            </strong>
                                        </td>

                                        <td>
                                            {coupon.discountValue != null
                                                ? `${coupon.discountValue}${coupon.discountType === "percentage" ? "%" : ""}`
                                                : "-"}
                                        </td>

                                        <td>{coupon.usedCount ?? 0}</td>

                                        <td>
                                            <span
                                                className={`coupon-status ${
                                                    String(coupon.status || "").toLowerCase()
                                                }`}
                                            >
                                                {coupon.status || "-"}
                                            </span>
                                        </td>

                                        <td>{formatDate(coupon.createdAt)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    );
}