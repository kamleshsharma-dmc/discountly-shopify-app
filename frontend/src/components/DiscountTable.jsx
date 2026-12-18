import { useLayoutEffect, useRef, useState } from "react";
import Pagination, { PAGE_SIZE } from "./Pagination";

export default function DiscountTable({
  discounts,
  loading,
  selectedIds,
  discountFilter,
  searchTerm,
  onToggleOne,
  onToggleAll,
}) {
  const [pageState, setPageState] = useState({
    filter: discountFilter,
    searchTerm,
    page: 1,
  });
  const paginationRef = useRef(null);
  const previousPaginationTop = useRef(null);
  const currentPage =
    pageState.filter === discountFilter && pageState.searchTerm === searchTerm
      ? pageState.page
      : 1;
  const normalizedSearch = searchTerm.trim().toLowerCase();
  const visibleDiscounts = discounts.filter((discount) => {
    const status = String(discount.status).toUpperCase();
    const matchesSearch =
      !normalizedSearch ||
      [discount.name, discount.code, discount.type].some((value) =>
        String(value || "").toLowerCase().includes(normalizedSearch)
      );
    if (!matchesSearch) return false;
    if (discountFilter === "active") {
      return status === "ACTIVE" && selectedIds.includes(discount.id);
    }
    if (discountFilter === "deactive") {
      return !selectedIds.includes(discount.id);
    }
    return true;
  });
  const pageCount = Math.max(1, Math.ceil(visibleDiscounts.length / PAGE_SIZE));
  const page = Math.min(currentPage, pageCount);
  const pageStart = (page - 1) * PAGE_SIZE;
  const pageDiscounts = visibleDiscounts.slice(
    pageStart,
    pageStart + PAGE_SIZE
  );
  const selectableDiscounts = visibleDiscounts.filter(
    (discount) =>
      ["ACTIVE", "EXPIRED"].includes(String(discount.status).toUpperCase())
  );
  const allSelected =
    selectableDiscounts.length > 0 &&
    selectableDiscounts.every((discount) => selectedIds.includes(discount.id));
  const someSelected = selectableDiscounts.some((discount) =>
    selectedIds.includes(discount.id)
  ) && !allSelected;

  function handlePageChange(nextPage) {
    previousPaginationTop.current = paginationRef.current
      ? paginationRef.current.getBoundingClientRect().top
      : null;
    setPageState({ filter: discountFilter, searchTerm, page: nextPage });
  }

  useLayoutEffect(() => {
    if (previousPaginationTop.current === null || !paginationRef.current) return;

    const newTop = paginationRef.current.getBoundingClientRect().top;
    window.scrollBy(0, newTop - previousPaginationTop.current);
    previousPaginationTop.current = null;
  }, [pageState]);

  return (
    <div className="table-scroll">
      <table className="discount-table">
        <thead>
          <tr>
            <th className="select-column">
              <label className="check-wrap" aria-label="Select all discounts">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(node) => {
                    if (node) node.indeterminate = someSelected;
                  }}
                  onChange={(e) =>
                    onToggleAll(
                      e.target.checked,
                      selectableDiscounts.map((discount) => discount.id)
                    )
                  }
                  disabled={selectableDiscounts.length === 0}
                />
                <span className="custom-check" aria-hidden="true" />
              </label>
            </th>
            <th>Discount Name</th>
            <th>Discount Code</th>
            <th>Type</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan="5">
                <div className="table-state">
                  <span className="spinner" />
                  Loading discounts...
                </div>
              </td>
            </tr>
          ) : visibleDiscounts.length === 0 ? (
            <tr>
              <td colSpan="5">
                <div className="table-state empty-state">
                  <span className="empty-icon">#</span>
                  <strong>
                    {discountFilter === "active"
                      ? "No active discounts found"
                      : discountFilter === "deactive"
                        ? "No deactive discounts found"
                        : "No discount codes found"}
                  </strong>
                  {normalizedSearch ? (
                    <small>Try a different search.</small>
                  ) : (
                    discountFilter === "all" && <small>Try refreshing the list.</small>
                  )}
                </div>
              </td>
            </tr>
          ) : (
            pageDiscounts.map((d) => {
              const status = String(d.status || "").toUpperCase();
              const isSelectable = ["ACTIVE", "EXPIRED"].includes(status);
              const isChecked = isSelectable && selectedIds.includes(d.id);
              const displayStatus =
                status === "ACTIVE" && !isChecked ? "DEACTIVE" : status;
              return (
                <tr key={d.id} className={isChecked ? "selected-row" : ""}>
                  <td className="select-column">
                    <label className="check-wrap" aria-label={`Select ${d.name}`}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!isSelectable}
                        onChange={() => onToggleOne(d.id)}
                      />
                      <span className="custom-check" aria-hidden="true" />
                    </label>
                  </td>
                  <td>
                    <div className="discount-name">
                      <span className="discount-avatar">{d.name?.charAt(0)?.toUpperCase() || "#"}</span>
                      <strong>{d.name}</strong>
                    </div>
                  </td>
                  <td><code className="discount-code">{d.code}</code></td>
                  <td><span className="type-badge">{d.type}</span></td>
                  <td>
                    <span className={`status-badge ${displayStatus === "ACTIVE" ? "active" : "inactive"}`}>
                      <span className="status-dot" />
                      {displayStatus}
                    </span>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
      <Pagination
        ariaLabel="Discount pages"
        currentPage={page}
        onPageChange={handlePageChange}
        paginationRef={paginationRef}
        totalItems={visibleDiscounts.length}
        totalPages={pageCount}
      />
    </div>
  );
}