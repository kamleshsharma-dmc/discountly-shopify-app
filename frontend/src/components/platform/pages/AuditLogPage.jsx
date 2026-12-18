import { useState } from "react";
import { qs, useApi } from "../../../services/platformApi";
import { StatusBadge, fmtDate, num } from "../ui";
import SearchSelect from "../SearchSelect";

/** Reusable audit list (Activity Logs page + campaign Activity tab) */
export function AuditList({ entityType = "", entityId = "", showFilters = false }) {
  const [page, setPage] = useState(1);
  const [f, setF] = useState({ entityType, outcome: "", actor: "", search: "" });
  const { data, loading } = useApi(`platform/audit-logs${qs({ ...f, entityId, page, pageSize: 50 })}`);
  const logs = data?.logs || [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const set = (k) => (e) => { setPage(1); setF((x) => ({ ...x, [k]: e.target.value })); };
  return (
    <div>
      {showFilters && (
        <div className="dp-toolbar">
          <SearchSelect value={f.entityType} onChange={(v) => set("entityType")({ target: { value: v } })} ariaLabel="Area" allLabel="All areas" searchPlaceholder="Search area…"
            options={["campaign", "code", "influencer", "discount", "bulk_job", "template", "user", "settings"].map((x) => ({ value: x, label: x }))} />
          <SearchSelect value={f.outcome} onChange={(v) => set("outcome")({ target: { value: v } })} ariaLabel="Outcome" allLabel="Any outcome" searchPlaceholder="Search outcome…"
            options={["success", "partial", "failed", "info"].map((x) => ({ value: x, label: x }))} />
          <input placeholder="Who (staff, Shopify admin, System)" value={f.actor} onChange={set("actor")} />
          <input type="search" placeholder="Search details" value={f.search} onChange={set("search")} />
        </div>
      )}
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead><tr><th>When</th><th>Who</th><th>What happened</th><th>Area</th><th>Outcome</th><th className="num">Records</th></tr></thead>
          <tbody>
            {loading && !logs.length && <tr><td colSpan={6} className="dp-empty">Loading…</td></tr>}
            {!loading && !logs.length && <tr><td colSpan={6} className="dp-empty">No activity yet.</td></tr>}
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(l.time, true)}</td>
                <td>{l.actor}</td>
                <td>{l.summary}{l.code && l.code !== "—" && l.entity_type === "discount" ? <> · <code>{l.code}</code></> : null}</td>
                <td className="muted">{l.entity_type}</td>
                <td><StatusBadge status={l.outcome} /></td>
                <td className="num">{num(l.affected_count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="dp-pagination">
          <span>{num(data.total)} entries</span>
          <span className="dp-actions">
            <button type="button" className="dp-btn small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            Page {page} of {pages}
            <button type="button" className="dp-btn small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </span>
        </div>
      )}
    </div>
  );
}

export default function AuditLogPage() {
  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div><h2>Activity logs</h2><p>Who created, changed, activated or deactivated a campaign or code — when, how many records, and whether it worked.</p></div>
      </div>
      <div className="dp-card"><AuditList showFilters /></div>
    </section>
  );
}
