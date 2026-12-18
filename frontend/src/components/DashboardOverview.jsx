
import { useState } from "react";
import { Link } from "react-router-dom";
import Pagination, { PAGE_SIZE } from "./Pagination";

const UNDERPERFORMING_ORDER_LIMIT = 5;

function formatCurrency(amount, currency) {
  const locale = currency === "INR" ? "en-IN" : "en-US";

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: currency === "INR" ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function getDiscountTotal(analytics, currency) {
  return analytics.reduce((total, item) => {
    const currencyEntry = Object.entries(item.currencies || {}).find(
      ([code]) => code.toUpperCase() === currency
    );

    return total + Number(currencyEntry?.[1]?.discountAmount || 0);
  }, 0);
}

function formatDiscountAmounts(currencies) {
  return formatCurrencyAmounts(currencies, "discountAmount");
}

function formatCurrencyAmounts(currencies, field) {
  const amounts = Object.entries(currencies || {})
    .filter(([, values]) => Number(values[field]) > 0)
    .map(([currency, values]) =>
      formatCurrency(Number(values[field]), currency.toUpperCase())
    );
  return amounts.length ? amounts.join(" · ") : "—";
}

function getDiscountCodes(discount) {
  const nestedCodes = [
    ...(discount.codes?.edges || []),
    ...(discount.node?.codes?.edges || []),
  ]
    .map((edge) => edge.node?.code)
    .filter(Boolean);
  const candidates = [
    discount.code,
    discount.discountCode,
    nestedCodes,
    discount.node?.code,
  ];
  const rawCodes = candidates.find((candidate) =>
    Array.isArray(candidate)
      ? candidate.length > 0
      : Boolean(candidate && String(candidate).trim() !== "—")
  ) || "";
  const codes = Array.isArray(rawCodes) ? rawCodes : String(rawCodes).split(",");

  return [...new Set(
    codes
      .map((code) => String(code).trim())
      .filter((code) => code && code !== "—")
  )];
}

// Check whether discount is expired
function isDiscountExpired(discount) {
  const status = String(discount.status || "").toUpperCase();

  if (status === "EXPIRED") return true;

  const endsAt = discount.endsAt || discount.ends_at;

  if (endsAt && new Date(endsAt).getTime() < Date.now()) {
    return true;
  }

  return false;
}

function buildPerformanceRows(discounts, analytics) {
  const rowsByCode = new Map();

  for (const item of analytics) {
    const code = String(item.discountCode || "").trim();
    if (!code) continue;

    rowsByCode.set(code.toLowerCase(), {
      ...item,
      discountCode: code,
      status: "NOT LISTED",
      discount: null,
    });
  }

  for (const discount of discounts) {
    const status = isDiscountExpired(discount)
      ? "EXPIRED"
      : String(discount.status || "UNKNOWN").toUpperCase();

    for (const code of getDiscountCodes(discount)) {
      const key = code.toLowerCase();
      const current = rowsByCode.get(key);

      rowsByCode.set(key, {
        discountCode: code,
        totalOrders: current?.totalOrders || 0,
        currencies: current?.currencies || {},
        status,
        discount,
      });
    }
  }

  const statusOrder = {
    ACTIVE: 0,
    SCHEDULED: 1,
    EXPIRED: 2,
    "NOT LISTED": 3,
  };

  return [...rowsByCode.values()].sort(
    (first, second) =>
      (statusOrder[first.status] ?? 4) - (statusOrder[second.status] ?? 4) ||
      Number(second.totalOrders || 0) - Number(first.totalOrders || 0) ||
      first.discountCode.localeCompare(second.discountCode)
  );
}

export default function DashboardOverview({ data, loading, error }) {
  const [expiredPage, setExpiredPage] = useState(1);
  const [underperformingPage, setUnderperformingPage] = useState(1);
  const analytics = data?.analytics || [];
  const discounts = data?.discounts || [];
  const expiredDiscounts = discounts
    .filter(isDiscountExpired)
    .flatMap((discount) =>
      getDiscountCodes(discount).map((code) => ({
        id: discount.id,
        code,
      }))
    );
  const activeDiscounts = discounts.filter(
    (discount) =>
      !isDiscountExpired(discount) &&
      String(discount.status || "ACTIVE").toUpperCase() === "ACTIVE"
  );
  const activeDiscountCodeCount = new Set(
    activeDiscounts
      .flatMap(getDiscountCodes)
      .map((code) => code.toLowerCase())
  ).size;
  const performanceRows = buildPerformanceRows(discounts, analytics);

  const summaryCards = [
    {
      label: "Total Orders",
      value: loading ? "—" : (data?.totalOrders ?? 0),
      icon: "↗",
    },
    {
      label: "Active Discount Codes",
      value: loading
        ? "—"
        : activeDiscountCodeCount,
      icon: "%",
    },
    {
      label: "INR Discount",
      value: loading
        ? "—"
        : formatCurrency(getDiscountTotal(analytics, "INR"), "INR"),
      icon: "₹",
    },
    {
      label: "USD Discount",
      value: loading
        ? "—"
        : formatCurrency(getDiscountTotal(analytics, "USD"), "USD"),
      icon: "$",
    },
  ];

  // Match discount code with its analytics
  const getOrderCount = (code) => {
    const item = analytics.find(
      (entry) =>
        String(entry.discountCode || "").toLowerCase() === code.toLowerCase()
    );

    return Number(item?.totalOrders || 0);
  };

  const underperformingDiscounts = loading
    ? []
    : activeDiscounts
        .flatMap((discount) =>
          getDiscountCodes(discount).map((code) => ({
            code,
            orders: getOrderCount(code),
          }))
        )
        .filter(({ orders }) => orders <= UNDERPERFORMING_ORDER_LIMIT);
  const expiredTotalPages = Math.max(
    1,
    Math.ceil(expiredDiscounts.length / PAGE_SIZE)
  );
  const underperformingTotalPages = Math.max(
    1,
    Math.ceil(underperformingDiscounts.length / PAGE_SIZE)
  );
  const visibleExpiredDiscounts = expiredDiscounts.slice(
    (Math.min(expiredPage, expiredTotalPages) - 1) * PAGE_SIZE,
    Math.min(expiredPage, expiredTotalPages) * PAGE_SIZE
  );
  const visibleUnderperformingDiscounts = underperformingDiscounts.slice(
    (Math.min(underperformingPage, underperformingTotalPages) - 1) * PAGE_SIZE,
    Math.min(underperformingPage, underperformingTotalPages) * PAGE_SIZE
  );

  return (
    <section
      className="analytics-overview"
      aria-labelledby="dashboard-title"
    >
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {/* Summary Cards */}
      <section
        className="analytics-summary-grid"
        aria-label="Order and discount summary"
      >
        {summaryCards.map((card) => {
          const contents = (
            <>
              <span className="analytics-summary-icon" aria-hidden="true">
                {card.icon}
              </span>
              <span className="analytics-summary-label">
                {card.label}
              </span>
              <strong className="analytics-summary-value">
                {card.value}
              </strong>
            </>
          );

          return card.label === "Total Orders" ? (
            <Link
              className="analytics-summary-card analytics-summary-link"
              to="/orders"
              key={card.label}
              aria-label={`View ${card.value} orders`}
            >
              {contents}
            </Link>
          ) : (
            <article
              className="analytics-summary-card"
              key={card.label}
            >
              {contents}
            </article>
          );
        })}
      </section>

      {/* Discount Performance */}
      <section
        className="analytics-performance-card"
        aria-labelledby="performance-title"
      >
        <div className="analytics-performance-heading">
          <div>
            <h2 id="performance-title">Discount Performance</h2>
            <p>Usage, revenue and discount value by discount code.</p>
          </div>

          {!loading && (
            <span className="analytics-code-count">
              {performanceRows.length}{" "}
              {performanceRows.length === 1 ? "code" : "codes"}
            </span>
          )}
        </div>

        <div className="analytics-table-scroll">
          <table className="analytics-performance-table">
            <thead>
              <tr>
                <th>Discount Code</th>
                <th>Status</th>
                <th>Orders</th>
                <th>Revenue</th>
                <th>Discount Applied</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="5">
                    <div className="analytics-table-state" role="status">
                      <span className="spinner" />
                      Loading discount performance...
                    </div>
                  </td>
                </tr>
              ) : performanceRows.length === 0 ? (
                <tr>
                  <td colSpan="5">
                    <div className="analytics-table-state">
                      No discount codes available.
                    </div>
                  </td>
                </tr>
              ) : (
                performanceRows.map((item) => (
                  <tr key={item.discountCode}>
                    <td>
                      <strong>{item.discountCode}</strong>
                    </td>

                    <td>
                      <span
                        className={`performance-status performance-status-${item.status.toLowerCase().replace(/\s+/g, "-")}`}
                      >
                        {item.status}
                      </span>
                    </td>

                    <td>
                      <Link
                        className="analytics-orders-link"
                        to={`/orders?discountCode=${encodeURIComponent(
                          item.discountCode
                        )}`}
                        aria-label={`View ${item.totalOrders} orders using ${item.discountCode}`}
                      >
                        {item.totalOrders}
                      </Link>
                    </td>

                    <td>
                      {formatCurrencyAmounts(item.currencies, "revenue")}
                    </td>

                    <td>
                      {formatDiscountAmounts(item.currencies)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Discount Code Health */}
      <section className="discount-health-section">
        <div className="discount-health-heading">
          <div>
            <h2>Discount Code Health</h2>
            <p>Identify expired and underperforming discount codes.</p>
          </div>
        </div>

        <div className="discount-health-grid">
          {/* Expired Codes */}
          <article className="discount-health-card">
            <div className="discount-health-card-top">
              <span className="health-icon expired-icon">!</span>
              <span className="health-status expired-status">
                Expired
              </span>
            </div>

            <h3>Expired Codes</h3>
            <strong className="health-count">
              {loading ? "—" : expiredDiscounts.length}
            </strong>
            <p>Discount codes whose expiry date has passed.</p>

            <div className="health-code-list">
              {loading ? (
                <span className="health-empty">Loading discount statuses...</span>
              ) : expiredDiscounts.length === 0 ? (
                <span className="health-empty">
                  No expired discount codes.
                </span>
              ) : (
                visibleExpiredDiscounts.map((discount, index) => (
                  <div
                    className="health-code-row"
                    key={`${discount.id || "expired"}-${discount.code}-${index}`}
                  >
                    <strong>{discount.code}</strong>
                    <span className="health-status expired-status">
                      Expired
                    </span>
                  </div>
                ))
              )}
              {!loading && expiredTotalPages > 1 && (
                <Pagination
                  ariaLabel="Expired discount code pages"
                  currentPage={Math.min(expiredPage, expiredTotalPages)}
                  onPageChange={setExpiredPage}
                  totalItems={expiredDiscounts.length}
                  totalPages={expiredTotalPages}
                />
              )}
            </div>
          </article>

          {/* Underperforming Codes */}
          <article className="discount-health-card">
            <div className="discount-health-card-top">
              <span className="health-icon low-icon">↓</span>
              <span className="health-status low-status">
                Low Usage
              </span>
            </div>

            <h3>Underperforming Codes</h3>
            <strong className="health-count">
              {loading ? "—" : underperformingDiscounts.length}
            </strong>
            <p>
              Active codes with {UNDERPERFORMING_ORDER_LIMIT} or fewer
              associated orders.
            </p>

            <div className="health-code-list">
              {loading ? (
                <span className="health-empty">Loading usage data...</span>
              ) : underperformingDiscounts.length === 0 ? (
                <span className="health-empty">
                  No underperforming codes.
                </span>
              ) : (
                visibleUnderperformingDiscounts.map(({ code, orders }) => (
                    <div className="health-code-row" key={code}>
                      <strong>{code}</strong>
                      <span className="health-order-count">
                        {orders} orders
                      </span>
                    </div>
                  ))
              )}
              {!loading && underperformingTotalPages > 1 && (
                <Pagination
                  ariaLabel="Underperforming discount code pages"
                  currentPage={Math.min(
                    underperformingPage,
                    underperformingTotalPages
                  )}
                  onPageChange={setUnderperformingPage}
                  totalItems={underperformingDiscounts.length}
                  totalPages={underperformingTotalPages}
                />
              )}
            </div>
          </article>
        </div>
      </section>
    </section>
  );
}
