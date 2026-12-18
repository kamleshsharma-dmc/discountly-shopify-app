export default function ConfirmModal({ open, count, onCancel, onConfirm, submitting }) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <div className="modal-icon">!</div>
        <h3 id="confirm-title">Confirm Bulk Deactivation</h3>
        <p>
          Are you sure you want to deactivate <strong>{count}</strong> unchecked discount code(s)?
        </p>
        <div className="modal-actions">
          <button className="button button-secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </button>
          <button
            className="button button-danger"
            onClick={onConfirm}
            disabled={submitting}
          >
            {submitting ? "Deactivating..." : "Yes, Deactivate"}
          </button>
        </div>
      </div>
    </div>
  );
}