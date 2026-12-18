import ActivityLog from "./ActivityLog";
import ConfirmModal from "./ConfirmModal";
import DiscountTable from "./DiscountTable";

export default function DiscountManagement({
  discounts,
  selectedIds,
  discountFilter,
  searchTerm,
  logs,
  loading,
  submitting,
  error,
  successMessage,
  isSuccessMessageExiting,
  selectedExpiredIds,
  unselectedActiveIds,
  modalOpen,
  onRefresh,
  onSearchChange,
  onFilterChange,
  onSelectActive,
  onActivateSelected,
  onRequestDeactivate,
  onCancelDeactivate,
  onToggleOne,
  onToggleAll,
  onClearLogs,
  onConfirmDeactivate,
}) {
  const activeCount = discounts.filter(
    (discount) => String(discount.status).toUpperCase() === "ACTIVE"
  ).length;
  const inactiveCount = discounts.length - activeCount;

  return (
    <>
      <section className="manager-card dashboard-card">
        <header className="manager-header">
          <div>
            <h1>Discount Management</h1>
          </div>
          <div className="header-actions">
            <button
              className="button button-secondary"
              onClick={onRefresh}
              disabled={loading || submitting}
            >
              <span className="refresh-icon" aria-hidden="true">↻</span>
              Refresh
            </button>
          </div>
        </header>

        <section className="dashboard-stats" aria-label="Discount summary">
          <article className="stat-card">
            <strong className="stat-value">{discounts.length}</strong>
            <span className="stat-label">Total</span>
          </article>
          <article className="stat-card stat-card-active">
            <strong className="stat-value">{activeCount}</strong>
            <span className="stat-label">Active</span>
          </article>
          <article className="stat-card stat-card-inactive">
            <strong className="stat-value">{inactiveCount}</strong>
            <span className="stat-label">Inactive</span>
          </article>
        </section>

        {error && (
          <div className="error-banner" role="alert">
            <span>!</span>
            {error}
          </div>
        )}
        {successMessage && (
          <div
            className={`success-banner${isSuccessMessageExiting ? " is-exiting" : ""}`}
            role="status"
          >
            <span aria-hidden="true">✓</span>
            {successMessage}
          </div>
        )}

        <section className="discount-section" id="discount-codes">
          <div className="section-title-row">
            <h2>Discount Codes</h2>
          </div>
          <div className="discount-toolbar">
            <label className="search-field">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4 4" />
              </svg>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Search discounts..."
                aria-label="Search discounts"
              />
            </label>
            <div className="discount-controls">
              <div className="filter-actions" aria-label="Discount filters">
                <button
                  className="filter-pill"
                  onClick={() => onFilterChange("all")}
                  aria-pressed={discountFilter === "all"}
                >
                  All discounts
                </button>
                <button
                  className="filter-pill"
                  onClick={onSelectActive}
                  aria-pressed={discountFilter === "active"}
                  disabled={
                    loading ||
                    !discounts.some(
                      (discount) =>
                        String(discount.status).toUpperCase() === "ACTIVE"
                    )
                  }
                >
                  Active
                </button>
                <button
                  className="filter-pill"
                  onClick={() =>
                    onFilterChange((current) =>
                      current === "deactive" ? "all" : "deactive"
                    )
                  }
                  aria-pressed={discountFilter === "deactive"}
                >
                  Deactive
                </button>
              </div>
              <div className="discount-actions">
                <button
                  className="button button-success"
                  onClick={onActivateSelected}
                  disabled={selectedExpiredIds.length === 0 || submitting}
                >
                  Activate
                  <span className="button-count">{selectedExpiredIds.length}</span>
                </button>
                <button
                  className="button button-danger"
                  onClick={onRequestDeactivate}
                  disabled={unselectedActiveIds.length === 0 || submitting}
                >
                  Deactivate
                  <span className="button-count">{unselectedActiveIds.length}</span>
                </button>
              </div>
            </div>
          </div>

          <DiscountTable
            discounts={discounts}
            loading={loading}
            selectedIds={selectedIds}
            discountFilter={discountFilter}
            searchTerm={searchTerm}
            onToggleOne={onToggleOne}
            onToggleAll={onToggleAll}
          />
        </section>
      </section>

      <div id="activity-logs">
        <ActivityLog logs={logs} onClear={onClearLogs} />
      </div>

      <ConfirmModal
        open={modalOpen}
        count={unselectedActiveIds.length}
        onCancel={onCancelDeactivate}
        onConfirm={onConfirmDeactivate}
        submitting={submitting}
      />
    </>
  );
}
