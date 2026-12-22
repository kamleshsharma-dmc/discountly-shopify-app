import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { download, platformApi, qs } from "../../services/platformApi";
import SearchSelect from "./SearchSelect";
import { JobProgress, Modal, StatusBadge, fmtDate, money, num } from "./ui";
import { useStaff } from "./useStaff";

const ACTIONS = {
  publish: { verb: "Publish", desc: "Draft or failed codes are created in Shopify on the campaign's discount." },
  activate: { verb: "Activate", desc: "Codes start working at checkout right away (until the campaign end date). In a paused campaign, codes you did not select stay off." },
  deactivate: { verb: "Deactivate", desc: "Codes stop working at checkout right away. Order history is kept, and you can activate them again later. If every live code in a campaign is deactivated, the whole campaign is paused." },
  sync: { verb: "Sync", desc: "Reads each code's current state from Shopify (useful after changes made directly in Shopify admin)." },
  delete: { verb: "Delete", desc: "Codes are permanently removed from Shopify and Discountly. Codes that have orders can't be deleted (to keep reporting history) — deactivate those instead." },
};
const STATUSES = ["Draft", "Scheduled", "Active", "Inactive", "Expired", "Failed"];
// Backend ke ELIGIBLE.sync jaisa: in statuses wale campaign codes sync ho sakte hain, agar pehle se synced nahi
const SYNC_STATUSES = ["Active", "Scheduled", "Inactive", "Expired", "Failed"];
const canSync = (c) => Boolean(c.campaignId) && SYNC_STATUSES.includes(c.status) && !c.synced;

export default function CodesTable({ campaignId = "", influencerId = "", currency = "INR", onChanged, showCampaign = true, initialJobId = null, initialStatus = "" }) {
  const staff = useStaff();
  const isAdmin = ["admin", "owner"].includes(staff?.role);
  const canEdit = staff && staff.role !== "viewer";
  const [f, setF] = useState({ search: "", status: initialStatus, campaign: "", createdFrom: "", createdTo: "", expiresFrom: "", expiresTo: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 50 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState([]);
  const [allMatching, setAllMatching] = useState(false);
  const [confirm, setConfirm] = useState(null); // { action, scope: 'selected'|'all'|'one', ids }
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState(initialJobId);
  const [campaigns, setCampaigns] = useState([]);
  const [syncableById, setSyncableById] = useState(() => new Map()); // pages badalne par bhi selected codes ki sync state yaad rahe

  useEffect(() => { if (showCampaign && !campaignId) platformApi.campaigns().then((d) => setCampaigns(d.campaigns || [])).catch(() => {}); }, [showCampaign, campaignId]);

  const query = useMemo(() => ({
    campaignId: campaignId || f.campaign || undefined,
    influencerId: influencerId || undefined,
    search: f.search || undefined,
    status: f.status || undefined,
    createdFrom: f.createdFrom ? new Date(`${f.createdFrom}T00:00:00`).toISOString() : undefined,
    createdTo: f.createdTo ? new Date(`${f.createdTo}T23:59:59`).toISOString() : undefined,
    expiresFrom: f.expiresFrom ? new Date(`${f.expiresFrom}T00:00:00`).toISOString() : undefined,
    expiresTo: f.expiresTo ? new Date(`${f.expiresTo}T23:59:59`).toISOString() : undefined,
  }), [campaignId, influencerId, f]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const d = await platformApi.codes({ ...query, page, pageSize: 50 });
      setData(d);
      setSyncableById((prev) => { const m = new Map(prev); d.items.forEach((c) => m.set(c.id, canSync(c))); return m; });
    } catch (e) { setError(e.message); }
    setLoading(false);
  }, [query, page]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { setSelected([]); setAllMatching(false); }, [query]);

  const setFilter = (k) => (e) => { setPage(1); setF((x) => ({ ...x, [k]: e.target.value })); };
  const pageIds = data.items.map((c) => c.id);
  const pageAllOn = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const count = allMatching ? data.total : selected.length;
  // Sync tabhi jab chune gaye codes mein kam se kam ek abhi sync nahi hua
  const syncDisabled = allMatching ? (data.syncableTotal ?? 1) === 0 : !selected.some((id) => syncableById.get(id) !== false);
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  function open(action, scope, ids = []) { setTyped(""); setConfirm({ action, scope, ids }); }

  async function run() {
    const { action, scope, ids } = confirm;
    setBusy(true);
    try {
      const out = scope === "one"
        ? await platformApi.codeAction(ids[0], action)
        : await platformApi.bulkCodes({ action, confirm: action === "delete" ? typed : true, ...(scope === "all" ? { filter: query } : { couponIds: ids }) });
      setJobId(out.job.id);
      setSelected([]);
      setAllMatching(false);
      setConfirm(null);
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  }

  const bulkButton = (action) => (
    <button key={action} type="button" className={`dp-btn small${action === "delete" ? " danger" : ""}`} onClick={() => open(action, allMatching ? "all" : "selected", selected)}
      disabled={action === "sync" && syncDisabled} title={action === "sync" && syncDisabled ? "Already synced with Shopify. Sync is available again after a code changes." : undefined}>
      {ACTIONS[action].verb}
    </button>
  );

  return (
    <div className="dp-page" style={{ gap: 12 }}>
      {jobId && <JobProgress jobId={jobId} onDone={() => { load(); onChanged?.(); }} onDismiss={() => setJobId(null)} />}
      <div className="dp-card">
        <div className="dp-toolbar">
          <input type="search" placeholder="Search code, influencer or campaign" value={f.search} onChange={setFilter("search")} />
          <SearchSelect value={f.status} onChange={(v) => setFilter("status")({ target: { value: v } })} ariaLabel="Status" allLabel="All statuses" searchPlaceholder="Search status…"
            options={STATUSES.map((s) => ({ value: s, label: s }))} />
          {showCampaign && !campaignId && (
            <SearchSelect value={f.campaign} onChange={(v) => setFilter("campaign")({ target: { value: v } })} ariaLabel="Campaign" allLabel="All campaigns" searchPlaceholder="Search campaigns…"
              options={campaigns.map((c) => ({ value: c.id, label: c.name }))} />
          )}
          <label className="dp-muted">Created <input type="date" value={f.createdFrom} onChange={setFilter("createdFrom")} aria-label="Created from" /> – <input type="date" value={f.createdTo} onChange={setFilter("createdTo")} aria-label="Created to" /></label>
          <label className="dp-muted">Expires <input type="date" value={f.expiresFrom} onChange={setFilter("expiresFrom")} aria-label="Expires from" /> – <input type="date" value={f.expiresTo} onChange={setFilter("expiresTo")} aria-label="Expires to" /></label>
          <button type="button" className="dp-btn" onClick={() => download(`codes/export${qs(query)}`, "discount-codes.csv").catch((e) => alert(e.message))}>Export CSV</button>
        </div>

        {isAdmin && count > 0 && (
          <div className="dp-bulkbar">
            <span>{num(count)} selected</span>
            {!allMatching && pageAllOn && data.total > selected.length && (
              <button type="button" className="dp-link" onClick={() => setAllMatching(true)}>Select all {num(data.total)} matching codes</button>
            )}
            <span style={{ flex: 1 }} />
            {["activate", "deactivate", "publish", "sync", "delete"].map(bulkButton)}
            <button type="button" className="dp-link" onClick={() => { setSelected([]); setAllMatching(false); }}>Clear</button>
          </div>
        )}
        {!isAdmin && staff && <p className="dp-muted" style={{ marginTop: 0 }}>Bulk actions are available to admins. You can still manage single codes.</p>}
        {error && <p className="dp-error-text">{error}</p>}

        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead>
              <tr>
                {isAdmin && <th style={{ width: 36 }}><input type="checkbox" aria-label="Select page" checked={pageAllOn} onChange={(e) => { setAllMatching(false); setSelected(e.target.checked ? [...new Set([...selected, ...pageIds])] : selected.filter((id) => !pageIds.includes(id))); }} /></th>}
                <th>Code</th><th>Status</th>{showCampaign && !campaignId && <th>Campaign</th>}<th>Influencer</th><th>Window</th>
                <th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th><th className="num">Commission</th>{canEdit && <th />}
              </tr>
            </thead>
            <tbody>
              {loading && data.items.length === 0 && <tr><td colSpan={11} className="dp-empty">Loading codes…</td></tr>}
              {!loading && data.items.length === 0 && <tr><td colSpan={11} className="dp-empty">No codes match these filters.</td></tr>}
              {data.items.map((c) => (
                <tr key={c.id}>
                  {isAdmin && <td><input type="checkbox" aria-label={`Select ${c.code}`} checked={allMatching || selected.includes(c.id)} onChange={(e) => { setAllMatching(false); setSelected(e.target.checked ? [...selected, c.id] : selected.filter((x) => x !== c.id)); }} /></td>}
                  <td style={{ whiteSpace: "nowrap" }}>
                    <code>{c.code}</code>
                    {c.lastError && c.status === "Failed" && <div className="dp-error-text" title={c.lastError} style={{ whiteSpace: "normal", maxWidth: 220 }}>{c.lastError.slice(0, 80)}</div>}
                  </td>
                  <td><StatusBadge status={c.status} /></td>
                  {showCampaign && !campaignId && <td>{c.campaignId ? <Link className="dp-link" to={`/campaigns/${c.campaignId}`}>{c.campaignName}</Link> : <span className="muted">{c.campaignName || "—"}</span>}</td>}
                  <td><Link className="dp-link" to={`/influencer/${c.influencerId}`}>{c.influencerName}</Link></td>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>{c.startsAt ? <>{fmtDate(c.startsAt)}<br />→ {c.endsAt ? fmtDate(c.endsAt) : "no end"}</> : "—"}</td>
                  <td className="num">{num(c.orders)}</td>
                  <td className="num">{money(c.revenue, currency)}</td>
                  <td className="num">{money(c.discount, currency)}</td>
                  <td className="num">{money(c.commission, currency)}</td>
                  {canEdit && (
                    <td>
                      <select className="dp-input" style={{ minWidth: 110, minHeight: 30, padding: "2px 8px" }} value="" aria-label={`Actions for ${c.code}`}
                        onChange={(e) => e.target.value && open(e.target.value, "one", [c.id])}>
                        <option value="">Actions…</option>
                        {["Draft", "Failed", "Inactive", "Scheduled"].includes(c.status) && <option value="activate">Activate now</option>}
                        {["Active", "Scheduled", "Draft", "Failed"].includes(c.status) && <option value="deactivate">Deactivate</option>}
                        {["Draft", "Failed"].includes(c.status) && <option value="publish">Publish to Shopify</option>}
                        {c.inShopify && canSync(c) && <option value="sync">Sync from Shopify</option>}
                        {isAdmin && <option value="delete">Delete</option>}
                      </select>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="dp-pagination">
          <span>{num(data.total)} code(s)</span>
          <span className="dp-actions">
            <button type="button" className="dp-btn small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            Page {page} of {pages}
            <button type="button" className="dp-btn small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </span>
        </div>
      </div>

      {confirm && (
        <Modal open title={`${ACTIONS[confirm.action].verb} ${confirm.scope === "one" ? "1 code" : `${num(confirm.scope === "all" ? data.total : confirm.ids.length)} code(s)`}?`}
          onClose={() => setConfirm(null)}
          footer={<>
            <button type="button" className="dp-btn" onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className={`dp-btn ${["delete", "deactivate"].includes(confirm.action) ? "danger" : "primary"}`} disabled={busy || (confirm.action === "delete" && confirm.scope !== "one" && typed !== "DELETE")} onClick={run}>
              {busy ? "Starting…" : ACTIONS[confirm.action].verb}
            </button>
          </>}>
          <p style={{ margin: 0 }}>{ACTIONS[confirm.action].desc}</p>
          {confirm.scope === "all" && <p style={{ margin: 0 }}><strong>This applies to every code matching the current filters, not just this page.</strong></p>}
          <p className="dp-muted" style={{ margin: 0 }}>Codes whose status doesn’t allow this action are skipped and reported. You’ll see each code’s result when the job finishes.</p>
          {confirm.action === "delete" && confirm.scope !== "one" && (
            <div className="dp-field"><label>Type DELETE to confirm</label><input value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
          )}
        </Modal>
      )}
    </div>
  );
}
