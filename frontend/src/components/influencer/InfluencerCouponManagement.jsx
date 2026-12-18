
import { useEffect, useState } from "react";

import {
  fetchAllInfluencerCouponsApi,
  fetchInfluencerCouponsApi,
  fetchInfluencersApi,
  createInfluencerCouponApi,
} from "../../services/influencerCouponApi";

import FeedbackMessage from "../common/FeedbackMessage";


export default function InfluencerCouponManagement() {
  const [influencers, setInfluencers] = useState([]);
  const [coupons, setCoupons] = useState([]);

  const [influencerId, setInfluencerId] = useState("");
  const [discountType, setDiscountType] = useState("amount_off_products");
  const [discountValue, setDiscountValue] = useState("");
  const [startsAt, setStartsAt] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // PAGINATION
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  useEffect(() => {
    loadInitialData();
  }, []);

  // LOAD INFLUENCERS AND COUPONS
  async function loadInitialData() {
    try {
      setLoading(true);
      setError("");

      const [influencerResponse, couponResponse] = await Promise.all([
        fetchInfluencersApi(),
        fetchAllInfluencerCouponsApi(),
      ]);

      setInfluencers(
        Array.isArray(influencerResponse) ? influencerResponse : []
      );

      setCoupons(
        Array.isArray(couponResponse) ? couponResponse : []
      );

      setCurrentPage(1);
    } catch (err) {
      console.error("Initial Data Error:", err);
      setError(err.message || "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }

  // FILTER COUPONS BY INFLUENCER
  async function handleInfluencerChange(value) {
    setInfluencerId(value);
    setCurrentPage(1);
    setError("");
    setSuccess("");

    try {
      setLoading(true);

      const response = value
        ? await fetchInfluencerCouponsApi(value)
        : await fetchAllInfluencerCouponsApi();

      setCoupons(
        Array.isArray(response) ? response : []
      );
    } catch (err) {
      console.error("Coupon Filter Error:", err);
      setError(err.message || "Failed to filter coupons.");
    } finally {
      setLoading(false);
    }
  }

  // CREATE INFLUENCER COUPON
  async function handleCreateCoupon(event) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!influencerId) {
      setError("Please select an influencer.");
      return;
    }

    if (
      !discountValue ||
      Number(discountValue) <= 0 ||
      Number(discountValue) > 100
    ) {
      setError(
        "Enter a valid discount percentage between 1 and 100."
      );
      return;
    }

    try {
      setSaving(true);

      const percentage = Number(discountValue) / 100;

      const payload = {
        influencerId,
        discountType,
        discountValue: Number(discountValue),

        discountInput: {
          startsAt: startsAt
            ? new Date(startsAt).toISOString()
            : new Date().toISOString(),

          customerGets: {
            value: {
              percentage,
            },
            items: {
              all: true,
            },
          },

          context: {
            all: "ALL",
          },
        },
      };

      const response = await createInfluencerCouponApi(payload);

      setSuccess(
        response.message || "Coupon created successfully."
      );

      setDiscountValue("");
      setStartsAt("");

      await handleInfluencerChange(influencerId);

      // Newly created coupon list starts from page 1
      setCurrentPage(1);
    } catch (err) {
      console.error("Create Coupon Error:", err);
      setError(err.message || "Failed to create coupon.");
    } finally {
      setSaving(false);
    }
  }

  // RESET FILTER
  function handleReset() {
    setInfluencerId("");
    setDiscountValue("");
    setStartsAt("");
    setError("");
    setSuccess("");
    setCurrentPage(1);

    loadInitialData();
  }

  // ========================================
  // PAGINATION LOGIC
  // ========================================

  const totalCoupons = coupons.length;

  const totalPages = Math.ceil(
    totalCoupons / itemsPerPage
  );

  const startIndex = (currentPage - 1) * itemsPerPage;

  const paginatedCoupons = coupons.slice(
    startIndex,
    startIndex + itemsPerPage
  );

  // Keep current page valid when records change
  useEffect(() => {
    if (totalPages === 0) {
      setCurrentPage(1);
    } else if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  return (
    <div className="influencer-coupon-page">

      {/* PAGE HEADER */}
      <div className="coupon-page-header">
        <div>
          <h2>Influencer Coupons</h2>
          <p>
            Create and manage influencer discount coupons.
          </p>
        </div>

        <button
          type="button"
          className="coupon-refresh-btn"
          onClick={loadInitialData}
          disabled={loading}
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      <FeedbackMessage
        type="error"
        message={error}
        onDismiss={() => setError("")}
      />
      <FeedbackMessage
        type="success"
        message={success}
        onDismiss={() => setSuccess("")}
      />

      {/* CREATE COUPON FORM */}
      <div className="coupon-create-card">

        <h3>Create Influencer Coupon</h3>

        <form onSubmit={handleCreateCoupon}>

          <div className="coupon-form-grid">

            {/* INFLUENCER */}
            <div className="coupon-form-group">
              <label>Select Influencer *</label>

              <select
                value={influencerId}
                onChange={(e) =>
                  handleInfluencerChange(e.target.value)
                }
                required
              >
                <option value="">
                  Select Influencer
                </option>

                {influencers.map((influencer) => (
                  <option
                    key={influencer._id}
                    value={influencer._id}
                    disabled={influencer.status === "Inactive"}
                  >
                    {influencer.name} ({influencer.email})
                  </option>
                ))}
              </select>

              {influencers.length === 0 && (
                <small>
                  No influencers found. Please check the Influencer API.
                </small>
              )}
            </div>

            {/* DISCOUNT TYPE */}
            <div className="coupon-form-group">
              <label>Discount Type *</label>

              <select
                value={discountType}
                onChange={(e) =>
                  setDiscountType(e.target.value)
                }
              >
                <option value="amount_off_products">
                  Percentage off products
                </option>

                <option value="amount_off_order">
                  Percentage off order
                </option>
              </select>
            </div>

            {/* DISCOUNT VALUE */}
            <div className="coupon-form-group">
              <label>Discount Percentage *</label>

              <div className="coupon-input-suffix">
                <input
                  type="number"
                  min="1"
                  max="100"
                  placeholder="Enter percentage"
                  value={discountValue}
                  onChange={(e) =>
                    setDiscountValue(e.target.value)
                  }
                  required
                />

                <span>%</span>
              </div>
            </div>

            {/* START DATE */}
            <div className="coupon-form-group">
              <label>Start Date</label>

              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) =>
                  setStartsAt(e.target.value)
                }
              />
            </div>

          </div>

          <div className="coupon-form-note">
            A unique coupon code will be generated automatically
            and assigned to the selected influencer.
          </div>

          <div className="coupon-form-actions">

            <button
              type="button"
              className="coupon-refresh-btn"
              onClick={handleReset}
              disabled={saving}
            >
              Reset
            </button>

            <button
              type="submit"
              disabled={saving || influencers.length === 0}
              className="coupon-submit-btn"
            >
              {saving ? "Creating..." : "Generate Coupon"}
            </button>

          </div>

        </form>
      </div>

      {/* COUPON LIST */}
      <div className="coupon-list-card">

        <div className="coupon-list-header">
          <div className="coupon-list-title-row">
            <div>
              <h3>Coupon List</h3>
              <p>View all generated influencer coupons.</p>
            </div>
            <span className="coupon-count">{totalCoupons} Coupons</span>
          </div>

          <div className="coupon-table-wrapper">
            <table className="coupon-table">
              <thead>
                <tr>
                  <th>Sr. No.</th>
                  <th>Influencer</th>
                  <th>Email</th>
                  <th>Campaign</th>
                  <th>Coupon Code</th>
                  <th>Discount</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Created Date</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="9" className="coupon-empty">
                      Loading coupons...
                    </td>
                  </tr>
                ) : totalCoupons === 0 ? (
                  <tr>
                    <td colSpan="9" className="coupon-empty">
                      No coupons found
                    </td>
                  </tr>
                ) : (
                  paginatedCoupons.map((coupon, index) => (
                    <tr key={coupon._id}>
                      <td>{startIndex + index + 1}</td>
                      <td>{coupon.influencerId?.name || "-"}</td>
                      <td>{coupon.influencerId?.email || "-"}</td>
                      <td>{coupon.campaignName || "-"}</td>
                      <td>
                        <strong className="coupon-code">
                          {coupon.couponCode}
                        </strong>
                      </td>
                      <td>{coupon.discountValue}%</td>
                      <td>
                        {coupon.discountType?.replaceAll("_", " ") || "-"}
                      </td>
                      <td>
                        <span
                          className={`coupon-status ${
                            coupon.status === "Active" ? "active" : "inactive"
                          }`}
                        >
                          {coupon.status || "-"}
                        </span>
                      </td>
                      <td>
                        {coupon.createdAt
                          ? new Date(coupon.createdAt).toLocaleDateString()
                          : "-"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* PAGINATION */}
        {!loading && totalCoupons > 0 && (
          <div className="coupon-pagination">

            <div className="coupon-pagination-info">
              Showing {startIndex + 1} to{" "}
              {Math.min(
                startIndex + itemsPerPage,
                totalCoupons
              )}{" "}
              of {totalCoupons} coupons
            </div>

            <div className="coupon-pagination-controls">

              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="coupon-pagination-limit"
                aria-label="Coupons per page"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>

              <button
                type="button"
                className="coupon-pagination-btn"
                onClick={() =>
                  setCurrentPage((prev) => prev - 1)
                }
                disabled={currentPage === 1}
              >
                Previous
              </button>

              {Array.from(
                { length: totalPages },
                (_, index) => index + 1
              ).map((page) => (
                <button
                  type="button"
                  key={page}
                  className={`coupon-pagination-btn ${
                    currentPage === page ? "active" : ""
                  }`}
                  onClick={() => setCurrentPage(page)}
                >
                  {page}
                </button>
              ))}

              <button
                type="button"
                className="coupon-pagination-btn"
                onClick={() =>
                  setCurrentPage((prev) => prev + 1)
                }
                disabled={currentPage === totalPages}
              >
                Next
              </button>

            </div>
          </div>
        )}

      </div>

    </div>
  );
}
