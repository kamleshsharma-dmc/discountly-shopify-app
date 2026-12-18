import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { download, platformApi, qs, useApi } from "../../../services/platformApi";
import {
  Banner, DateRange, JobProgress, Modal, Stats, StatusBadge, Tabs, TrendChart, describeDiscount, fmtDate, money, num,
} from "../ui";
import CodesTable from "../CodesTable";
import InfluencerSelector from "../InfluencerSelector";
import ImportInfluencersModal from "../../influencer/ImportInfluencersModal";
import { AuditList } from "./AuditLogPage";
import { useStaff } from "../useStaff";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "influencers", label: "Influencers" },
  { id: "codes", label: "Discount codes" },
  { id: "performance", label: "Performance" },
  { id: "activity", label: "Activity" },
];

export default function CampaignDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const staff = useStaff();
  const currency = staff?.currency || "INR";
  const [tab, setTab] = useState(params.get("tab") || "overview");
  const [jobId, setJobId] = useState(params.get("job"));
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dup, setDup] = useState(null);
  const [message, setMessage] = useState(null);
  const [showOrders, setShowOrders] = useState(false);
  const { data, loading, error, reload } = useApi(`campaigns/${id}`);

  if (loading && !data) return <section className="dp-page"><div className="dp-card dp-empty">Loading campaign…</div></section>;
  if (error) return <section className="dp-page"><Banner tone="critical" title="Could not load campaign">{error}</Banner></section>;

  const { campaign: c, jobs } = data;
  // Influencer profile se aaye to sirf usi influencer ka data dikhao (?influencer=<id>)
  const influencerFilter = params.get("influencer") || "";
  const codes = influencerFilter ? data.codes.filter((x) => String(x.influencerId) === influencerFilter) : data.codes;
  const focused = influencerFilter ? codes[0] || null : null;
  const stats = influencerFilter
    ? codes.reduce((s, x) => ({
      orders: s.orders + Number(x.orders || 0), revenue: s.revenue + Number(x.revenue || 0),
      discount: s.discount + Number(x.discount || 0), commission: s.commission + Number(x.commission || 0),
    }), { orders: 0, revenue: 0, discount: 0, commission: 0 })
    : data.stats;
  const codeStats = influencerFilter
    ? codes.reduce((s, x) => ({ ...s, [x.status]: (s[x.status] || 0) + 1 }), { total: codes.length })
    : data.codeStats;
  const clearInfluencerFilter = () => { params.delete("influencer"); setParams(params, { replace: true }); };
  const isAdmin = ["admin", "owner"].includes(staff?.role);
  const canEdit = staff && staff.role !== "viewer";
  const running = jobs.find((j) => ["queued", "running"].includes(j.status));
  const shownJob = jobId || running?.id;
  const live = (codeStats.Active || 0) + (codeStats.Scheduled || 0);
  const unpublished = (codeStats.Draft || 0) + (codeStats.Failed || 0);

  async function act(path, body, okText) {
    setBusy(true);
    try {
      const out = await platformApi.campaignAction(c.id, path, body);
      if (out.job) setJobId(out.job.id);
      setMessage({ tone: "success", text: okText });
      setConfirm(null);
      reload();
      return out;
    } catch (e) {
      setMessage({ tone: "critical", text: e.message });
      setConfirm(null);
      return null;
    } finally {
      setBusy(false);
    }
  }

  const CONFIRMS = {
    activate: { title: "Activate campaign now?", body: `Creates the campaign discount in Shopify with ${unpublished} code(s) and makes them usable immediately.`, label: "Activate", run: () => act("launch", { mode: "activate" }, "Campaign activated. Codes are being published.") },
    schedule: { title: "Schedule campaign?", body: `Creates the campaign in Shopify now. Codes start working on ${fmtDate(c.startsAt, true)}.`, label: "Schedule", run: () => act("launch", { mode: "schedule" }, "Campaign scheduled.") },
    pause: { title: "Pause campaign?", body: `All ${live} live code(s) stop working right away. You can resume later.`, label: "Pause", danger: true, run: () => act("pause", {}, "Campaign paused.") },
    resume: { title: "Resume campaign?", body: "Codes in Shopify start working again until the end date.", label: "Resume", run: () => act("resume", {}, "Campaign resumed.") },
    complete: { title: "Complete campaign?", body: "Ends the campaign now and deactivates its codes. Reports and order history are kept.", label: "Complete", danger: true, run: () => act("complete", {}, "Campaign completed.") },
    template: { title: "Save as template?", body: "Saves the type, duration, discount rule and code format for new campaigns.", label: "Save template", run: () => act("save-template", { name: `${c.name} template` }, "Template saved.") },
    delete: {
      title: "Delete draft campaign?", body: "This permanently deletes the draft and its unpublished codes.", label: "Delete", danger: true,
      run: async () => { try { await platformApi.deleteCampaign(c.id); navigate("/campaigns"); } catch (e) { setMessage({ tone: "critical", text: e.message }); setConfirm(null); } },
    },
  };

  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div>
          <button type="button" className="dp-link" onClick={() => navigate("/campaigns")}>← Campaigns</button>
          <div className="dp-title-row" style={{ marginTop: 6 }}><h2>{c.name}</h2><StatusBadge status={c.status} /></div>
          <p>{fmtDate(c.startsAt, true)} → {c.endsAt ? fmtDate(c.endsAt, true) : "no end date"} · {describeDiscount(c.discountKind, c.discountConfig, currency)}</p>
        </div>
        {canEdit && (
          <div className="dp-actions">
            <button type="button" className="dp-btn" onClick={() => navigate(`/campaigns/${c.id}/edit`)}>Edit</button>
            <button type="button" className="dp-btn" onClick={() => setDup({ name: `${c.name} (copy)`, prefix: c.codeSettings?.prefix || "" })}>Duplicate</button>
            <button type="button" className="dp-btn" onClick={() => setConfirm("template")}>Save as template</button>
            {c.status === "draft" && new Date(c.startsAt) > new Date() && <button type="button" className="dp-btn soft" onClick={() => setConfirm("schedule")}>Schedule</button>}
            {c.status === "draft" && <button type="button" className="dp-btn primary" onClick={() => setConfirm("activate")}>Activate now</button>}
            {isAdmin && ["active", "scheduled"].includes(c.status) && <button type="button" className="dp-btn" onClick={() => setConfirm("pause")}>Pause</button>}
            {isAdmin && c.status === "paused" && <button type="button" className="dp-btn primary" onClick={() => setConfirm("resume")}>Resume</button>}
            {isAdmin && !["completed", "draft"].includes(c.status) && <button type="button" className="dp-btn danger" onClick={() => setConfirm("complete")}>Complete</button>}
            {isAdmin && c.status === "draft" && !c.shopifyDiscountId && <button type="button" className="dp-btn danger" onClick={() => setConfirm("delete")}>Delete</button>}
          </div>
        )}
      </div>

      {influencerFilter && (
        <div className="dp-card dp-toolbar" style={{ margin: 0, justifyContent: "space-between" }}>
          <span>
            Showing only <strong>{focused?.influencerName || "this influencer"}</strong>
            {focused?.code && <> · code <code>{focused.code}</code></>} in this campaign
          </span>
          <span className="dp-actions">
            <Link className="dp-btn small" to={`/influencer/${influencerFilter}`}>← Back to profile</Link>
            <button type="button" className="dp-btn small" onClick={clearInfluencerFilter}>Show all influencers</button>
          </span>
        </div>
      )}
      {message && <Banner tone={message.tone} onClose={() => setMessage(null)}>{message.text}</Banner>}
      {shownJob && <JobProgress jobId={shownJob} onDone={reload} onDismiss={() => { setJobId(null); params.delete("job"); setParams(params, { replace: true }); }} />}
      {codeStats.Failed > 0 && !running && (
        <Banner tone="critical" title={`${codeStats.Failed} code(s) failed to publish`}>Open the Discount codes tab and filter by “Failed” to see each reason. Fix the code if needed, then Publish or Activate it again.</Banner>
      )}
      {c.lastError && <Banner tone="warning" title="Last Shopify error">{c.lastError}</Banner>}

      <div className="dp-card" style={{ padding: "4px 12px 0" }}><Tabs tabs={TABS} value={tab} onChange={setTab} /></div>

      {tab === "overview" && (
        <>
          <Stats items={[
            { label: "Orders", value: num(stats.orders), onClick: () => setShowOrders(true), help: "Click to see the orders" },
            { label: "Revenue", value: money(stats.revenue, currency), help: "Net sales after discounts & refunds" },
            { label: "Discount given", value: money(stats.discount, currency) },
            { label: "Commission", value: money(stats.commission, currency) },
          ]} />
          <Stats six items={[
            { label: "Codes", value: num(codeStats.total) },
            { label: "Active", value: num(codeStats.Active) },
            { label: "Scheduled", value: num(codeStats.Scheduled) },
            { label: "Inactive / expired", value: num((codeStats.Inactive || 0) + (codeStats.Expired || 0)) },
            { label: "Draft", value: num(codeStats.Draft) },
            { label: "Failed", value: num(codeStats.Failed) },
          ]} />
          <div className="dp-grid-even">
            <div className="dp-card">
              <h3>Settings</h3>
              <dl className="dp-review" style={{ marginTop: 12 }}>
                <dt>Type</dt><dd>{c.campaignType}</dd>
                <dt>Description</dt><dd>{c.description || "—"}</dd>
                <dt>Discount</dt><dd>{describeDiscount(c.discountKind, c.discountConfig, currency)}</dd>
                <dt>Usage</dt><dd>{c.discountConfig?.limitTotalUses ? `${c.discountConfig.usageLimit} total uses` : "Unlimited"}{c.discountConfig?.appliesOncePerCustomer ? " · once per customer" : ""}</dd>
                <dt>Code format</dt><dd>{c.codeSettings?.prefix || "(no prefix)"} · {c.codeSettings?.style || "legacy"}</dd>
                <dt>Shopify</dt><dd>{c.shopifyDiscountId ? `Discount #${c.shopifyDiscountId.split("/").pop()} (${c.shopifyStatus || "—"})` : "Not in Shopify yet"}</dd>
                <dt>Created</dt><dd>{c.createdBy || "—"} · {fmtDate(c.createdAt, true)}</dd>
              </dl>
            </div>
            <div className="dp-card">
              <h3>Recent bulk operations</h3>
              {jobs.length === 0 ? <p className="dp-muted">None yet.</p> : jobs.map((j) => (
                <div className="dp-list-row" key={j.id}>
                  <Link className="dp-link" to={`/jobs/${j.id}`}>{j.job_type} · {fmtDate(j.created_at, true)}</Link>
                  <span className="dp-actions"><span className="dp-muted">{j.succeeded}/{j.total}</span><StatusBadge status={j.status} /></span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {tab === "influencers" && <InfluencersTab campaign={c} codes={codes} currency={currency} canEdit={canEdit} onChanged={reload} onJob={setJobId} />}
      {tab === "codes" && <CodesTable key={influencerFilter} campaignId={c.id} influencerId={influencerFilter} currency={currency} onChanged={reload} showCampaign={false} />}
      {tab === "performance" && <PerformanceTab campaign={c} currency={currency} influencerId={influencerFilter} />}
      {tab === "activity" && <div className="dp-card"><AuditList entityType="campaign" entityId={c.id} /></div>}

      {showOrders && (
        <OrdersModal campaign={c} influencerId={influencerFilter} influencerName={focused?.influencerName} currency={currency} onClose={() => setShowOrders(false)} />
      )}
      {confirm && (
        <Modal open title={CONFIRMS[confirm].title} onClose={() => setConfirm(null)}
          footer={<><button type="button" className="dp-btn" onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className={`dp-btn ${CONFIRMS[confirm].danger ? "danger" : "primary"}`} disabled={busy} onClick={CONFIRMS[confirm].run}>{busy ? "Working…" : CONFIRMS[confirm].label}</button></>}>
          <p style={{ margin: 0 }}>{CONFIRMS[confirm].body}</p>
        </Modal>
      )}
      {dup && (
        <Modal open title="Duplicate campaign" onClose={() => setDup(null)}
          footer={<><button type="button" className="dp-btn" onClick={() => setDup(null)}>Cancel</button>
            <button type="button" className="dp-btn primary" disabled={busy} onClick={async () => { const out = await act("duplicate", dup, "Campaign duplicated."); if (out?.campaign) { setDup(null); navigate(`/campaigns/${out.campaign.id}`); } }}>Duplicate</button></>}>
          <div className="dp-field"><label>New campaign name</label><input value={dup.name} onChange={(e) => setDup({ ...dup, name: e.target.value })} /></div>
          <div className="dp-field"><label>Code prefix</label><input value={dup.prefix} onChange={(e) => setDup({ ...dup, prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></div>
          <p className="dp-muted" style={{ margin: 0 }}>The copy is a draft starting tomorrow with the same duration, rule and influencers. New unique codes are generated. Adjust dates on the edit page.</p>
        </Modal>
      )}
    </section>
  );
}

const COMMISSION_LABEL = (c, currency) => (c.commissionType === "percentage" ? `${c.commissionValue}%` : c.commissionType === "fixed_per_order" ? `${money(c.commissionValue, currency)} / order` : "—");

function InfluencersTab({ campaign, codes, currency, canEdit, onChanged, onJob }) {
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [selection, setSelection] = useState([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");

  async function add() {
    setBusy(true);
    try {
      const out = await platformApi.addInfluencers(campaign.id, selection);
      if (out.job) onJob(out.job.id);
      setAdding(false); setSelection([]); onChanged();
    } catch (e) { setError(e.message); }
    setBusy(false);
  }
  async function saveCommission() {
    try { await platformApi.setCommission(campaign.id, editing.id, { commissionType: editing.commissionType, commissionValue: editing.commissionValue }); setEditing(null); onChanged(); }
    catch (e) { setError(e.message); }
  }
  async function remove(code) {
    if (!window.confirm(`Remove ${code.influencerName} (${code.code}) from this draft campaign?`)) return;
    try { await platformApi.removeDraftCode(campaign.id, code.id); onChanged(); } catch (e) { setError(e.message); }
  }

  return (
    <div className="dp-card">
      <div className="dp-card-header">
        <h3>{codes.length} influencer(s)</h3>
        {canEdit && campaign.status !== "completed" && (
          <div className="dp-actions">
            <button type="button" className="dp-btn" onClick={() => setImporting(true)}>Import CSV / Excel into campaign</button>
            <button type="button" className="dp-btn primary" onClick={() => setAdding(true)}>+ Add influencers</button>
          </div>
        )}
      </div>
      {error && <p className="dp-error-text">{error}</p>}
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead><tr><th>Influencer</th><th>Code</th><th>Status</th><th>Commission</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Earned</th>{canEdit && <th />}</tr></thead>
          <tbody>
            {codes.length === 0 && <tr><td colSpan={8} className="dp-empty">No influencers yet.</td></tr>}
            {codes.map((c) => (
              <tr key={c.id}>
                <td><Link className="dp-link" to={`/influencer/${c.influencerId}`}>{c.influencerName}</Link>{c.influencerHandle && <div className="muted">@{c.influencerHandle}</div>}</td>
                <td><code>{c.code}</code></td>
                <td><StatusBadge status={c.status} /></td>
                <td>{COMMISSION_LABEL(c, currency)}</td>
                <td className="num">{num(c.orders)}</td>
                <td className="num">{money(c.revenue, currency)}</td>
                <td className="num">{money(c.commission, currency)}</td>
                {canEdit && (
                  <td><div className="dp-actions">
                    <button type="button" className="dp-btn small" onClick={() => setEditing({ ...c })}>Commission</button>
                    {!c.inShopify && ["Draft", "Failed"].includes(c.status) && <button type="button" className="dp-btn small danger" onClick={() => remove(c)}>Remove</button>}
                  </div></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={adding} wide title="Add influencers" onClose={() => setAdding(false)}
        footer={<><button type="button" className="dp-btn" onClick={() => setAdding(false)}>Cancel</button><button type="button" className="dp-btn primary" disabled={!selection.length || busy} onClick={add}>{busy ? "Adding…" : `Add ${selection.length} influencer(s)`}</button></>}>
        <p className="dp-muted" style={{ margin: 0 }}>A unique code is generated for each new influencer{["active", "scheduled", "paused"].includes(campaign.status) ? " and added to the Shopify discount right away" : ""}.</p>
        <InfluencerSelector value={selection} onChange={setSelection} excludeIds={codes.map((c) => c.influencerId)} currency={currency} />
      </Modal>

      {editing && (
        <Modal open title={`Commission for ${editing.influencerName}`} onClose={() => setEditing(null)}
          footer={<><button type="button" className="dp-btn" onClick={() => setEditing(null)}>Cancel</button><button type="button" className="dp-btn primary" onClick={saveCommission}>Save</button></>}>
          <div className="dp-field"><label>Type</label>
            <select value={editing.commissionType} onChange={(e) => setEditing({ ...editing, commissionType: e.target.value })}>
              <option value="none">No commission</option><option value="percentage">% of revenue</option><option value="fixed_per_order">Fixed per order</option>
            </select>
          </div>
          {editing.commissionType !== "none" && (
            <div className="dp-field"><label>Value</label><input type="number" min="0" value={editing.commissionValue} onChange={(e) => setEditing({ ...editing, commissionValue: Number(e.target.value) })} /></div>
          )}
          <p className="dp-muted" style={{ margin: 0 }}>Commission is calculated on non-cancelled orders that used this code.</p>
        </Modal>
      )}

      {importing && (
        <ImportInfluencersModal campaignId={campaign.id} campaignName={campaign.name} existingInfluencers={[]}
          onClose={() => setImporting(false)} onImported={(out) => { if (out?.job) onJob(out.job.id); onChanged(); }} />
      )}
    </div>
  );
}

/** Orders card click: is campaign (aur filter ho to us influencer) ke orders */
function OrdersModal({ campaign, influencerId, influencerName, currency, onClose }) {
  const { data, loading, error } = useApi(`reports/orders${qs({ campaignId: campaign.id, influencerId: influencerId || undefined })}`);
  const rows = data?.rows || [];
  const title = `Orders · ${campaign.name}${influencerId && influencerName ? ` · ${influencerName}` : ""}`;
  return (
    <Modal open wide title={title} onClose={onClose}
      footer={<button type="button" className="dp-btn" onClick={onClose}>Close</button>}>
      {error && <p className="dp-error-text">{error}</p>}
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead><tr><th>Order</th><th>Date</th>{!influencerId && <th>Influencer</th>}<th>Code</th><th className="num">Revenue</th><th className="num">Discount</th><th className="num">Commission</th><th>Payment</th></tr></thead>
          <tbody>
            {loading && !data && <tr><td colSpan={8} className="dp-empty">Loading orders…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={8} className="dp-empty">No orders yet.</td></tr>}
            {rows.map((o) => (
              <tr key={o.id}>
                <td><strong>{o.order_number || o.shopify_order_id}</strong></td>
                <td className="muted">{fmtDate(o.order_date, true)}</td>
                {!influencerId && <td>{o.influencer_id ? <Link className="dp-link" to={`/influencer/${o.influencer_id}`}>{o.influencer_name}</Link> : "—"}</td>}
                <td><code>{o.coupon_code}</code></td>
                <td className="num">{money(o.revenue, currency)}</td>
                <td className="num">{money(o.discount, currency)}</td>
                <td className="num">{money(o.commission, currency)}</td>
                <td className="muted">{o.financial_status || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="dp-muted" style={{ margin: 0 }}>Cancelled orders are not included, same as the Orders count.</p>
    </Modal>
  );
}

function PerformanceTab({ campaign, currency, influencerId = "" }) {
  const [range, setRange] = useState({ preset: "all" });
  const f = { campaignId: campaign.id, influencerId: influencerId || undefined, from: range.from, to: range.to };
  const trends = useApi(`reports/trends${qs({ ...f, from: range.from || campaign.startsAt })}`);
  const infs = useApi(`reports/influencers${qs(f)}`);
  const codes = useApi(`reports/codes${qs(f)}`);
  return (
    <div className="dp-page" style={{ gap: 14 }}>
      <div className="dp-card"><div className="dp-toolbar" style={{ margin: 0 }}><DateRange value={range.preset} onChange={setRange} /></div></div>
      <div className="dp-card"><h3>Daily trend</h3><TrendChart rows={trends.data?.rows || []} series={[{ key: "revenue", label: "Revenue" }, { key: "orders", label: "Orders" }, { key: "discount", label: "Discount" }]} /></div>
      <div className="dp-card">
        <div className="dp-card-header"><h3>By influencer</h3><button type="button" className="dp-btn small" onClick={() => download(`reports/influencers${qs({ ...f, format: "csv" })}`, `${campaign.name}-influencers.csv`)}>Export CSV</button></div>
        <div className="dp-table-wrap"><table className="dp-table">
          <thead><tr><th>Influencer</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th><th className="num">Commission</th></tr></thead>
          <tbody>{(infs.data?.rows || []).map((r) => <tr key={r.id}><td>{r.name}</td><td className="num">{num(r.orders)}</td><td className="num">{money(r.revenue, currency)}</td><td className="num">{money(r.discount, currency)}</td><td className="num">{money(r.commission, currency)}</td></tr>)}</tbody>
        </table></div>
      </div>
      <div className="dp-card">
        <div className="dp-card-header"><h3>By code</h3><button type="button" className="dp-btn small" onClick={() => download(`reports/codes${qs({ ...f, format: "csv" })}`, `${campaign.name}-codes.csv`)}>Export CSV</button></div>
        <div className="dp-table-wrap"><table className="dp-table">
          <thead><tr><th>Code</th><th>Influencer</th><th>Status</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th><th>Last order</th></tr></thead>
          <tbody>{(codes.data?.rows || []).map((r) => <tr key={r.id}><td><code>{r.code}</code></td><td>{r.influencer_name}</td><td><StatusBadge status={r.status} /></td><td className="num">{num(r.orders)}</td><td className="num">{money(r.revenue, currency)}</td><td className="num">{money(r.discount, currency)}</td><td className="muted">{fmtDate(r.last_order_at)}</td></tr>)}</tbody>
        </table></div>
      </div>
    </div>
  );
}
