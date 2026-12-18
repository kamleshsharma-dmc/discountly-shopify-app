
import { useState } from "react";
import { Link } from "react-router-dom";
import { fetchDiscountOrderProductsApi } from "../services/discountApi";

function formatCurrency(value, currency) {
  const amount = Number(value) || 0;

  return new Intl.NumberFormat(
    currency === "INR" ? "en-IN" : "en-US",
    {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  ).format(amount);
}

function formatOrderDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString();
}

function OrderProducts({ order, currency }) {
  const [products, setProducts] = useState(order.products || []);
  const [pageInfo, setPageInfo] = useState(
    order.productsPageInfo || { hasNextPage: false, endCursor: null }
  );
  const [cursorHistory, setCursorHistory] = useState([null]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function changePage(direction) {
    if (loading) return;

    const currentPageIndex = cursorHistory.length - 1;
    if (direction === "previous" && currentPageIndex === 0) return;
    if (direction === "next" && !pageInfo.hasNextPage) return;

    const after =
      direction === "next"
        ? pageInfo.endCursor
        : cursorHistory[currentPageIndex - 1];
    if (direction === "next" && !after) return;

    setLoading(true);
    setError("");
    try {
      const data = await fetchDiscountOrderProductsApi(order.id, { after });
      setProducts(data.products || []);
      setPageInfo(data.pageInfo || { hasNextPage: false, endCursor: null });
      setCursorHistory((history) =>
        direction === "next" ? [...history, after] : history.slice(0, -1)
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="order-products-section">
      <div className="order-products-scroll">
        <table className="order-products-table">
          <caption className="visually-hidden">
            Products and pricing for {order.orderName || "this order"}
          </caption>
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">SKU</th>
              <th scope="col">Qty</th>
              <th scope="col">Unit</th>
              <th scope="col">Subtotal</th>
              <th scope="col">Discount</th>
              <th scope="col">Net</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product, index) => (
              <tr key={`${product.sku || product.productName}-${index}`}>
                <td>
                  <strong>{product.productName}</strong>
                  {product.variantName && <small>{product.variantName}</small>}
                </td>
                <td>{product.sku || "—"}</td>
                <td>{product.quantity ?? 0}</td>
                <td>{formatCurrency(product.price, currency)}</td>
                <td>{formatCurrency(product.lineTotal, currency)}</td>
                <td className="product-discount">
                  -{formatCurrency(product.discountAmount, currency)}
                </td>
                <td>
                  <strong>
                    {formatCurrency(product.discountedLineTotal, currency)}
                  </strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {error && <div className="product-page-error" role="alert">{error}</div>}

      {(cursorHistory.length > 1 || pageInfo.hasNextPage) && (
        <nav className="product-pagination" aria-label={`Products for ${order.orderName}`}>
          <button
            type="button"
            className="orders-page-button"
            onClick={() => changePage("previous")}
            disabled={loading || cursorHistory.length === 1}
          >
            Previous
          </button>
          <span>
            {loading ? "Loading" : `${products.length} items · Page ${cursorHistory.length}`}
          </span>
          <button
            type="button"
            className="orders-page-button"
            onClick={() => changePage("next")}
            disabled={loading || !pageInfo.hasNextPage}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}

export default function OrdersOverview({
  orders = [],
  loading,
  error,
  discountCode,
  hasNextPage,
  currentPage,
  onPreviousPage,
  onNextPage,
}) {
  return (
    <section className="orders-overview" aria-labelledby="orders-title">
      <header className="orders-page-heading">
        <div>
          <Link
            className="orders-back-link"
            to="/dashboard"
          >
            <span aria-hidden="true">←</span>
            Back to Dashboard
          </Link>

          <h1 id="orders-title">
            {discountCode ? `Orders for ${discountCode}` : "Orders"}
          </h1>
        </div>

        {!loading && (
          <span className="orders-count">
            <strong>{orders.length}</strong>
            <span>{orders.length === 1 ? "order" : "orders"} on this page</span>
          </span>
        )}
      </header>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="orders-state" role="status">
          <span className="spinner" />
          Loading orders...
        </div>
      ) : orders.length === 0 ? (
        <div className="orders-state">
          {discountCode
            ? `No orders for ${discountCode}.`
            : "No orders found."}
        </div>
      ) : (
        <div className="orders-list">
          {orders.map((order) => {
            const currency = order.currency || "USD";
            const products = order.products || [];
            const codes = order.discountCodes || [];

            return (
              <article
                className="order-card"
                key={order.id || order.orderName}
              >
                {/* Order Header */}
                <header className="order-card-header">
                  <div className="order-card-heading">
                    <div>
                      <h2>{order.orderName || "Order"}</h2>

                      <time dateTime={order.createdAt}>
                        {formatOrderDate(order.createdAt)}
                      </time>
                    </div>
                  </div>

                  <div className="order-card-total">
                    <span>TOTAL</span>
                    <strong>
                      {formatCurrency(order.totalPrice, currency)}
                    </strong>
                  </div>
                </header>

                {/* Discount Codes */}
                <div className="order-card-meta">
                  <div className="order-discount-group">
                    <span className="meta-label">CODE</span>
                    <div className="order-discount-codes" aria-label="Applied discount codes">
                      {codes.length ? (
                        codes.map((code) => (
                          <span className="order-discount-code" key={code}>
                            {code}
                          </span>
                        ))
                      ) : (
                        <span className="order-no-code">
                          No discount code
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="order-discount-total">
                    <span className="meta-label">SAVED</span>
                    <strong>
                      {formatCurrency(order.totalDiscount, currency)}
                    </strong>
                  </div>
                </div>

                {/* Products Table */}
                {products.length > 0 || order.productsPageInfo?.hasNextPage ? (
                  <OrderProducts order={order} currency={currency} />
                ) : (
                  <p className="order-no-products">
                    No product details available.
                  </p>
                )}

                {/* Order Price Summary */}
                <div className="order-price-summary">
                  <h3>Breakdown</h3>

                  <div className="price-summary-row">
                    <span>Subtotal</span>
                    <strong>
                      {formatCurrency(order.subtotal, currency)}
                    </strong>
                  </div>

                  <div className="price-summary-row">
                    <span>Shipping</span>
                    <strong>
                      {formatCurrency(order.shipping, currency)}
                    </strong>
                  </div>

                  {Number(order.tax) > 0 && (
                    <div className="price-summary-row">
                      <span>Tax</span>
                      <strong>
                        {formatCurrency(order.tax, currency)}
                      </strong>
                    </div>
                  )}

                  {Number(order.additionalFees) > 0 && (
                    <div className="price-summary-row">
                      <span>Fees</span>
                      <strong>
                        {formatCurrency(order.additionalFees, currency)}
                      </strong>
                    </div>
                  )}

                  {Number(order.duties) > 0 && (
                    <div className="price-summary-row">
                      <span>Duties</span>
                      <strong>
                        {formatCurrency(order.duties, currency)}
                      </strong>
                    </div>
                  )}

                </div>
              </article>
            );
          })}
        </div>
      )}

      {!loading && orders.length > 0 && (currentPage > 1 || hasNextPage) && (
        <nav className="orders-pagination" aria-label="Orders pages">
          <button
            type="button"
            className="orders-page-button"
            onClick={onPreviousPage}
            disabled={currentPage === 1}
          >
            Previous
          </button>
          <span>
            Page <strong>{currentPage}</strong>
          </span>
          <button
            type="button"
            className="orders-page-button"
            onClick={onNextPage}
            disabled={!hasNextPage}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
