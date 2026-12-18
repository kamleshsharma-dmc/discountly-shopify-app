
import { useCallback, useEffect, useState } from "react";

import {
    fetchInfluencerReportSummaryApi,
    fetchInfluencerSalesReportApi,
    fetchIndividualInfluencerReportApi,
} from "../../services/influencerReportApi";



const PAGE_SIZE = 10;

// ========================================
// FORMAT CURRENCY
// ========================================

const formatCurrency = (amount, currency = "INR") => {
    const number = Number(amount) || 0;

    try {
        return new Intl.NumberFormat("en", {
            style: "currency",
            currency: currency || "INR",
            notation: "compact",
            compactDisplay: "short",
            maximumFractionDigits: 1,
        }).format(number);
    } catch {
        return `₹${new Intl.NumberFormat("en", {
            notation: "compact",
            maximumFractionDigits: 1,
        }).format(number)}`;
    }
};

// ========================================
// FORMAT DATE
// ========================================

const formatDate = (date) => {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

// ========================================
// STATUS CLASS
// ========================================

const getStatusClass = (status) => {
    const value = String(status || "").toLowerCase();

    if (value.includes("cancel")) return "cancelled";
    if (value.includes("refund")) return "refunded";
    if (value.includes("pending")) return "pending";
    if (value.includes("paid")) return "paid";

    return "default";
};

// ========================================
// REUSABLE PAGINATION
// ========================================

function Pagination({ currentPage, totalPages, onPageChange }) {
    if (totalPages <= 1) return null;

    const start = Math.max(1, currentPage - 2);
    const end = Math.min(totalPages, currentPage + 2);

    const pages = [];

    for (let page = start; page <= end; page++) {
        pages.push(page);
    }

    return (
        <div className="ir-pagination">
            <div className="ir-pagination-info">
                Page {currentPage} of {totalPages}
            </div>

            <div className="ir-pagination-controls">
                <button
                    type="button"
                    className="ir-pagination-button"
                    disabled={currentPage === 1}
                    onClick={() => onPageChange(currentPage - 1)}
                >
                    Previous
                </button>

                {pages.map((page) => (
                    <button
                        type="button"
                        key={page}
                        className={`ir-pagination-button ${
                            currentPage === page ? "active" : ""
                        }`}
                        onClick={() => onPageChange(page)}
                    >
                        {page}
                    </button>
                ))}

                <button
                    type="button"
                    className="ir-pagination-button"
                    disabled={currentPage === totalPages}
                    onClick={() => onPageChange(currentPage + 1)}
                >
                    Next
                </button>
            </div>
        </div>
    );
}

// ========================================
// MAIN COMPONENT
// ========================================

export default function InfluencerReport() {
    const [summary, setSummary] = useState({
        totalInfluencers: 0,
        totalOrders: 0,
        overallSales: 0,
        paidOrders: 0,
    });

    const [influencers, setInfluencers] = useState([]);

    const [selectedInfluencer, setSelectedInfluencer] = useState(null);
    const [individualReport, setIndividualReport] = useState(null);

    const [search, setSearch] = useState("");

    const [currentPage, setCurrentPage] = useState(1);
    const [orderPage, setOrderPage] = useState(1);

    const [loading, setLoading] = useState(true);
    const [detailLoading, setDetailLoading] = useState(false);

    const [error, setError] = useState("");
    const [detailError, setDetailError] = useState("");

    // ========================================
    // LOAD DASHBOARD
    // ========================================

    const loadDashboard = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const [summaryResponse, salesResponse] = await Promise.all([
                fetchInfluencerReportSummaryApi(),
                fetchInfluencerSalesReportApi(),
            ]);

            setSummary(
                summaryResponse?.summary || {
                    totalInfluencers: 0,
                    totalOrders: 0,
                    overallSales: 0,
                    paidOrders: 0,
                }
            );

            setInfluencers(salesResponse?.influencers || []);
        } catch (err) {
            setError(
                err.status === 401
                    ? "Your session expired. Please sign in again."
                    : err.message || "Failed to load influencer report."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    // ========================================
    // INITIAL LOAD
    // ========================================

    useEffect(() => {
        loadDashboard();
    }, [loadDashboard]);

    // ========================================
    // VIEW INDIVIDUAL REPORT
    // ========================================

    const handleViewReport = async (influencer) => {
        if (!influencer?.influencerId) {
            setDetailError("Influencer ID is missing.");
            return;
        }

        setSelectedInfluencer(influencer);
        setIndividualReport(null);
        setOrderPage(1);
        setDetailLoading(true);
        setDetailError("");
        setError("");

        try {
            const response = await fetchIndividualInfluencerReportApi(
                influencer.influencerId
            );

            setIndividualReport(response);
        } catch (err) {
            setDetailError(
                err.status === 401
                    ? "Your session expired. Please sign in again."
                    : err.message || "Failed to load influencer details."
            );
        } finally {
            setDetailLoading(false);
        }
    };

    // ========================================
    // BACK TO REPORTS
    // ========================================

    const handleBack = () => {
        setSelectedInfluencer(null);
        setIndividualReport(null);
        setDetailError("");
        setOrderPage(1);
    };

    // ========================================
    // SEARCH
    // ========================================

    const filteredInfluencers = influencers.filter((influencer) => {
        const searchValue = search.trim().toLowerCase();

        if (!searchValue) return true;

        return (
            influencer.name?.toLowerCase().includes(searchValue) ||
            influencer.email?.toLowerCase().includes(searchValue)
        );
    });

    // ========================================
    // DASHBOARD PAGINATION
    // ========================================

    const totalPages = Math.ceil(
        filteredInfluencers.length / PAGE_SIZE
    );

    const paginatedInfluencers = filteredInfluencers.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE
    );

    // ========================================
    // INDIVIDUAL ORDERS PAGINATION
    // ========================================

    const individualOrders = individualReport?.orders || [];

    const orderTotalPages = Math.ceil(
        individualOrders.length / PAGE_SIZE
    );

    const paginatedOrders = individualOrders.slice(
        (orderPage - 1) * PAGE_SIZE,
        orderPage * PAGE_SIZE
    );

    // ========================================
    // INITIAL LOADING
    // ========================================

    if (loading) {
        return (
            <div className="influencer-report-page">
                <div className="ir-loading">
                    <span className="ir-spinner"></span>
                    <p>Loading influencer reports...</p>
                </div>
            </div>
        );
    }

    // ========================================
    // RENDER
    // ========================================

    return (
        <div className="influencer-report-page">

            {/* ========================================
                INDIVIDUAL INFLUENCER REPORT
            ======================================== */}

            {selectedInfluencer ? (
                <div className="ir-detail-page">

                    {/* HEADER */}

                    <div className="ir-page-header ir-detail-header">
                        <div className="ir-detail-heading">
                            <button
                                type="button"
                                className="ir-back-button"
                                onClick={handleBack}
                            >
                                <span>←</span>
                                Back to Reports
                            </button>

                            <h1>Influencer Report</h1>

                            <p>
                                Performance and order details for{" "}
                                {individualReport?.influencer?.name ||
                                    selectedInfluencer.name ||
                                    "Influencer"}
                            </p>
                        </div>
                    </div>

                    {detailError && (
                        <div className="ir-error" role="alert">
                            {detailError}
                        </div>
                    )}

                    {detailLoading ? (
                        <div className="ir-loading">
                            <span className="ir-spinner"></span>
                            <p>Loading influencer details...</p>
                        </div>
                    ) : individualReport ? (
                        <>
                            {/* PROFILE */}

                            <div className="ir-profile-card ir-detail-profile">
                                <div className="ir-avatar">
                                    {(
                                        individualReport.influencer?.name ||
                                        selectedInfluencer.name ||
                                        "I"
                                    )
                                        .charAt(0)
                                        .toUpperCase()}
                                </div>

                                <div className="ir-profile-info">
                                    <h2>
                                        {individualReport.influencer?.name ||
                                            selectedInfluencer.name ||
                                            "-"}
                                    </h2>

                                    <p>
                                        {individualReport.influencer?.email ||
                                            selectedInfluencer.email ||
                                            "-"}
                                    </p>
                                </div>

                                <span
                                    className={`ir-status-badge ${
                                        String(
                                            individualReport.influencer?.status ||
                                            ""
                                        ).toLowerCase() === "active"
                                            ? "active"
                                            : "inactive"
                                    }`}
                                >
                                    {individualReport.influencer?.status ||
                                        "Unknown"}
                                </span>
                            </div>

                            {/* SUMMARY CARDS */}

                            <div className="ir-stats-grid ir-detail-stats-grid">

                                <div className="ir-stat-card">
                                    <div className="ir-stat-icon blue">
                                        ▤
                                    </div>

                                    <div className="ir-stat-content">
                                        <p>Total Orders</p>
                                        <h2>
                                            {individualReport.summary
                                                ?.totalOrders || 0}
                                        </h2>
                                    </div>
                                </div>

                                <div className="ir-stat-card">
                                    <div className="ir-stat-icon green">
                                        ₹
                                    </div>

                                    <div className="ir-stat-content">
                                        <p>Total Sales</p>
                                        <h2>
                                            {formatCurrency(
                                                individualReport.summary
                                                    ?.totalSales
                                            )}
                                        </h2>
                                    </div>
                                </div>

                                <div className="ir-stat-card">
                                    <div className="ir-stat-icon purple">
                                        ✓
                                    </div>

                                    <div className="ir-stat-content">
                                        <p>Paid Orders</p>
                                        <h2>
                                            {individualReport.summary
                                                ?.paidOrders || 0}
                                        </h2>
                                    </div>
                                </div>
                            </div>

                            {/* ORDERS TABLE */}

                            <div className="ir-table-card ir-detail-table-card">

                                <div className="ir-table-header">
                                    <div>
                                        <h2>Influencer Orders</h2>

                                        <p>
                                            Orders generated using influencer
                                            coupons
                                        </p>
                                    </div>

                                    <span className="ir-count">
                                        {individualOrders.length} Orders
                                    </span>
                                </div>

                                <div className="ir-table-wrapper">
                                    <table className="ir-table">
                                        <thead>
                                            <tr>
                                                <th>Shopify Order ID</th>
                                                <th>Order Date</th>
                                                <th>Order Value</th>
                                                <th>Coupon Code</th>
                                                <th>Status</th>
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {paginatedOrders.length > 0 ? (
                                                paginatedOrders.map(
                                                    (order, index) => (
                                                        <tr
                                                            key={`${order.shopifyOrderId || order.orderNumber}-${order.couponCode || index}`}
                                                        >
                                                            <td className="ir-order-id">
                                                                {order.orderNumber ||
                                                                    order.shopifyOrderId ||
                                                                    "-"}
                                                            </td>

                                                            <td>
                                                                {formatDate(
                                                                    order.orderDate
                                                                )}
                                                            </td>

                                                            <td className="ir-amount">
                                                                {formatCurrency(
                                                                    order.orderValue,
                                                                    order.currency
                                                                )}
                                                            </td>

                                                            <td>
                                                                <span className="coupon-code">
                                                                    {order.couponCode ||
                                                                        "-"}
                                                                </span>
                                                            </td>

                                                            <td>
                                                                <span
                                                                    className={`ir-order-status ${getStatusClass(
                                                                        order.orderStatus
                                                                    )}`}
                                                                >
                                                                    {order.orderStatus ||
                                                                        "Pending"}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    )
                                                )
                                            ) : (
                                                <tr>
                                                    <td
                                                        colSpan="5"
                                                        className="ir-empty"
                                                    >
                                                        No orders found for this
                                                        influencer.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>

                                <Pagination
                                    currentPage={orderPage}
                                    totalPages={orderTotalPages}
                                    onPageChange={setOrderPage}
                                />
                            </div>
                        </>
                    ) : null}
                </div>
            ) : (

                /* ========================================
                    MAIN DASHBOARD
                ======================================== */

                <>
                    <div className="ir-page-header">
                        <div>
                            <h1>Influencer Report</h1>

                            <p>
                                Influencer performance and sales overview
                            </p>
                        </div>

                        <button
                            type="button"
                            className="ir-refresh-button"
                            onClick={loadDashboard}
                            disabled={loading}
                        >
                            ↻ Refresh
                        </button>
                    </div>

                    {error && (
                        <div className="ir-error" role="alert">
                            {error}
                        </div>
                    )}

                    {/* OVERALL SUMMARY */}

                    <div className="ir-stats-grid">
                        <div className="ir-stat-card">
                            <div className="ir-stat-icon blue">
                                ♙
                            </div>

                            <div>
                                <p>Total Influencers</p>
                                <h2>{summary.totalInfluencers || 0}</h2>
                            </div>
                        </div>

                        <div className="ir-stat-card">
                            <div className="ir-stat-icon purple">
                                ▤
                            </div>

                            <div>
                                <p>Total Orders</p>
                                <h2>{summary.totalOrders || 0}</h2>
                            </div>
                        </div>

                        <div className="ir-stat-card">
                            <div className="ir-stat-icon green">
                                ₹
                            </div>

                            <div>
                                <p>Overall Sales</p>
                                <h2>
                                    {formatCurrency(summary.overallSales)}
                                </h2>
                            </div>
                        </div>

                        <div className="ir-stat-card">
                            <div className="ir-stat-icon orange">
                                ✓
                            </div>

                            <div>
                                <p>Paid Orders</p>
                                <h2>{summary.paidOrders || 0}</h2>
                            </div>
                        </div>
                    </div>

                    {/* INFLUENCER SALES TABLE */}

                    <div className="ir-table-card">
                        <div className="ir-table-header">
                            <div>
                                <h2>Influencer Sales Summary</h2>

                                <p>
                                    Sales performance of all influencers
                                </p>
                            </div>

                            <div className="ir-search-box">
                                <span>⌕</span>

                                <input
                                    type="text"
                                    placeholder="Search influencer..."
                                    value={search}
                                    onChange={(event) => {
                                        setSearch(event.target.value);
                                        setCurrentPage(1);
                                    }}
                                />
                            </div>
                        </div>

                        <div className="ir-table-wrapper">
                            <table className="ir-table">
                                <thead>
                                    <tr>
                                        <th>Sr. No.</th>
                                        <th>Influencer</th>
                                        <th>Email</th>
                                        <th>Orders</th>
                                        <th>Total Sales</th>
                                        <th>Paid Orders</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {paginatedInfluencers.length > 0 ? (
                                        paginatedInfluencers.map(
                                            (influencer, index) => (
                                                <tr
                                                    key={influencer.influencerId}
                                                >
                                                    <td>
                                                        {(currentPage - 1) *
                                                            PAGE_SIZE +
                                                            index +
                                                            1}
                                                    </td>

                                                    <td>
                                                        <div className="ir-name-cell">
                                                            <div className="ir-small-avatar">
                                                                {(
                                                                    influencer.name ||
                                                                    "I"
                                                                )
                                                                    .charAt(0)
                                                                    .toUpperCase()}
                                                            </div>

                                                            <strong>
                                                                {influencer.name ||
                                                                    "-"}
                                                            </strong>
                                                        </div>
                                                    </td>

                                                    <td>
                                                        {influencer.email || "-"}
                                                    </td>

                                                    <td>
                                                        {influencer.totalOrders ||
                                                            0}
                                                    </td>

                                                    <td className="ir-amount">
                                                        {formatCurrency(
                                                            influencer.totalSales
                                                        )}
                                                    </td>

                                                    <td>
                                                        {influencer.paidOrders ||
                                                            0}
                                                    </td>

                                                    <td>
                                                        <button
                                                            type="button"
                                                            className="ir-view-button"
                                                            onClick={() =>
                                                                handleViewReport(
                                                                    influencer
                                                                )
                                                            }
                                                        >
                                                            View
                                                        </button>
                                                    </td>
                                                </tr>
                                            )
                                        )
                                    ) : (
                                        <tr>
                                            <td
                                                colSpan="7"
                                                className="ir-empty"
                                            >
                                                No influencers found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <Pagination
                            currentPage={currentPage}
                            totalPages={totalPages}
                            onPageChange={setCurrentPage}
                        />
                    </div>
                </>
            )}
        </div>
    );
}
