export const PAGE_SIZE = 10;

export default function Pagination({
  ariaLabel,
  currentPage,
  onPageChange,
  paginationRef,
  totalItems,
  totalPages,
}) {
  if (totalItems === 0) return null;

  const firstItem = (currentPage - 1) * PAGE_SIZE + 1;
  const lastItem = Math.min(currentPage * PAGE_SIZE, totalItems);

  return (
    <nav ref={paginationRef} className="pagination" aria-label={ariaLabel}>
      <span className="pagination-summary">
        Showing <strong>{firstItem}–{lastItem}</strong> of{" "}
        <strong>{totalItems}</strong>
      </span>
      <div className="pagination-actions">
        <button
          className="button button-secondary"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
        >
          Previous
        </button>
        <span className="pagination-page">
          Page <strong>{currentPage}</strong> of {totalPages}
        </span>
        <button
          className="button button-secondary"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
