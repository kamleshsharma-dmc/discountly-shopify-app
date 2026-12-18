export default function DiscountTable({
  discounts,
  loading,
  selectedIds,
  rowResults,
  onToggleOne,
  onToggleAll,
}) {
  const allSelected =
    discounts.length > 0 && selectedIds.length === discounts.length;

  return (
    <table className="legacy-discount-table">
      <thead>
        <tr>
          <th>
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(e) => onToggleAll(e.target.checked)}
              disabled={discounts.length === 0}
            />
          </th>
          <th>Discount Name</th>
          <th>Code</th>
          <th>Type</th>
          <th>Status</th>
          <th>Result</th>
        </tr>
      </thead>
      <tbody>
        {loading ? (
          <tr>
            <td colSpan="6" className="legacy-table-state">Loading discounts...</td>
          </tr>
        ) : discounts.length === 0 ? (
          <tr>
            <td colSpan="6" className="legacy-table-state">No discount codes found.</td>
          </tr>
        ) : (
          discounts.map((d) => {
            const isChecked = selectedIds.includes(d.id);
            const result = rowResults[d.id];
            return (
              <tr key={d.id}>
                <td>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleOne(d.id)}
                  />
                </td>
                <td>{d.name}</td>
                <td>
                  <code>{d.code}</code>
                </td>
                <td>{d.type}</td>
                <td>{d.status}</td>
                <td>
                  {result ? (
                    <span className={`legacy-result ${result.success ? "legacy-result--success" : "legacy-result--error"}`}>
                      {result.success ? "✓ " : "✕ "}
                      {result.message}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}