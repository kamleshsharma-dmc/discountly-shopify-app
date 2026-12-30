import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { platformApi, qs, useApi } from "../../../services/platformApi";
import { Banner, JobProgress, Modal, StatusBadge, Tabs, fmtDate, money, num } from "../ui";
import { useStaff } from "../useStaff";

const TABS = ["all", "draft", "scheduled", "active", "paused", "completed"].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }));

const ACTIONS = {
  activate: { verb: "Activate", done: "activated", desc: "Draft campaigns are published to Shopify and paused ones resume. Campaigns with a future start date are scheduled for that date." },
  deactivate: { verb: "Deactivate", done: "deactivated", danger: true, desc: "The campaigns are paused and all their codes stop working at checkout right away. You can activate them again later." },
  add_tags: { verb: "Add tags", done: "tagged", tags: true, desc: "Tags are added to each campaign's discount in Shopify. Existing tags are kept." },
  remove_tags: { verb: "Remove tags", done: "updated", tags: true, desc: "These tags are removed from each campaign's discount in Shopify. Tags a campaign doesn't have are ignored." },
  delete: { verb: "Delete", done: "deleted", danger: true, desc: "The campaigns and their codes are permanently removed from Shopify and Discountly. Campaigns that have orders can't be deleted (to keep reporting history). Deactivate those instead." },
};
const plural = (n) => `${num(n)} campaign${n === 1 ? "" : "s"}`;

function MoreMenu({ onPick }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.type === "keydown" ? e.key === "Escape" : !ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const pick = (action) => { setOpen(false); onPick(action); };
  return (
    <div className="dp-menu" ref={ref}>
      <button type="button" className="dp-btn small" aria-label="More actions" aria-expanded={open} onClick={() => setOpen(!open)}>•••</button>
      {open && (
        <div className="dp-menu-list">
          <button type="button" onClick={() => pick("add_tags")}>Add tags</button>
          <button type="button" onClick={() => pick("remove_tags")}>Remove tags</button>
          <hr />
          <button type="button" className="danger" onClick={() => pick("delete")}>Delete campaigns</button>
        </div>
      )}
    </div>
  );
}

export default function CampaignsPage() {
  const navigate = useNavigate();
  const staff = useStaff();
  const currency = staff?.currency || "INR";
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const { data, loading, error, reload } = useApi(`campaigns${qs({ status: tab === "all" ? "" : tab, search })}`);
  const rows = data?.campaigns || [];
  const isAdmin = ["admin", "owner"].includes(staff?.role);
  const [picked, setPicked] = useState([]);
  const [action, setAction] = useState(null);
  const [text, setText] = useState(""); // tags, ya delete ke liye "DELETE"
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { action, ok, failed: [], error }
  const [jobIds, setJobIds] = useState([]);

  // Sirf wahi campaigns jo abhi list mein dikh rahe hain
  const selected = rows.filter((c) => picked.includes(c.id)).map((c) => c.id);
  const allOn = rows.length > 0 && selected.length === rows.length;
  const cols = isAdmin ? 9 : 8;
  const tags = text.split(",").map((t) => t.trim()).filter(Boolean);
  const current = ACTIONS[action];
  const ready = action === "delete" ? text === "DELETE" : !current?.tags || tags.length > 0;

  function open(next) { setText(""); setAction(next); }

  async function run() {
    setBusy(true);
    try {
      const { results } = await platformApi.bulkCampaigns({ action, campaignIds: selected, ...(current.tags ? { tags } : {}), ...(action === "delete" ? { confirm: text } : {}) });
      const failed = results.filter((r) => !r.ok);
      setResult({ action, ok: results.length - failed.length, failed });
      setJobIds(results.map((r) => r.jobId).filter(Boolean));
      setPicked(failed.map((r) => r.id));
    } catch (e) {
      setResult({ action, ok: 0, failed: [], error: e.message });
    } finally {
      setAction(null);
      setBusy(false);
      reload();
    }
  }

  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div><h2>Campaigns</h2><p>Every influencer code is managed through its parent campaign.</p></div>
        <div className="dp-actions">
          {staff?.role !== "viewer" && <button type="button" className="dp-btn primary" onClick={() => navigate("/campaigns/new")}>+ Create campaign</button>}
        </div>
      </div>
      {result && (
        <Banner tone={result.error ? "critical" : result.failed.length ? "warning" : "success"} onClose={() => setResult(null)}
          title={result.error || `${plural(result.ok)} ${ACTIONS[result.action].done}${result.failed.length ? `, ${num(result.failed.length)} could not be changed` : ""}`}>
          {result.failed.map((r) => <div key={r.id}>{r.name}: {r.error}</div>)}
        </Banner>
      )}
      {jobIds.map((id) => <JobProgress key={id} jobId={id} onDone={reload} onDismiss={() => setJobIds((x) => x.filter((j) => j !== id))} />)}
      <div className="dp-card">
        <Tabs tabs={TABS} value={tab} onChange={(t) => { setPicked([]); setTab(t); }} />
        <div className="dp-toolbar" style={{ marginTop: 14 }}>
          <input type="search" placeholder="Search campaigns" value={search} onChange={(e) => { setPicked([]); setSearch(e.target.value); }} />
          <button type="button" className="dp-btn" onClick={reload} disabled={loading}>Refresh</button>
        </div>
        {error && <p className="dp-error-text">{error}</p>}
        {isAdmin && selected.length > 0 && (
          <div className="dp-bulkbar">
            <span>{num(selected.length)} selected</span>
            <button type="button" className="dp-btn small" onClick={() => open("activate")}>Activate campaigns</button>
            <button type="button" className="dp-btn small" onClick={() => open("deactivate")}>Deactivate campaigns</button>
            <MoreMenu onPick={open} />
            <span style={{ flex: 1 }} />
            <button type="button" className="dp-link" onClick={() => setPicked([])}>Clear</button>
          </div>
        )}
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead>
              <tr>
                {isAdmin && (
                  <th style={{ width: 36 }}>
                    <input type="checkbox" aria-label="Select all campaigns" checked={allOn} ref={(el) => { if (el) el.indeterminate = selected.length > 0 && !allOn; }}
                      onChange={() => setPicked(allOn ? [] : rows.map((c) => c.id))} />
                  </th>
                )}
                <th>Campaign</th><th>Status</th><th>Runs</th><th className="num">Influencers</th><th className="num">Active codes</th>
                <th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th>
              </tr>
            </thead>
            <tbody>
              {loading && !rows.length && <tr><td colSpan={cols} className="dp-empty">Loading campaigns…</td></tr>}
              {!loading && !rows.length && (
                <tr><td colSpan={cols} className="dp-empty">No campaigns here yet. <Link className="dp-link" to="/campaigns/new">Create your first campaign</Link></td></tr>
              )}
              {rows.map((c) => (
                <tr key={c.id}>
                  {isAdmin && (
                    <td><input type="checkbox" aria-label={`Select ${c.name}`} checked={selected.includes(c.id)}
                      onChange={(e) => setPicked(e.target.checked ? [...selected, c.id] : selected.filter((x) => x !== c.id))} /></td>
                  )}
                  <td><Link className="dp-link" to={`/campaigns/${c.id}`}>{c.name}</Link><div className="muted">{c.campaign_type} · {c.discount_kind === "bxgy" ? "Buy X Get Y" : c.discount_kind === "free_shipping" ? "Free shipping" : "Amount off"}</div></td>
                  <td><StatusBadge status={c.status} /></td>
                  <td className="muted">{fmtDate(c.starts_at)} → {c.ends_at ? fmtDate(c.ends_at) : "no end"}</td>
                  <td className="num">{num(c.influencers)}</td>
                  <td className="num">{num(c.active_codes)} / {num(c.codes)}</td>
                  <td className="num">{num(c.orders)}</td>
                  <td className="num">{money(c.revenue, currency)}</td>
                  <td className="num">{money(c.discount, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {current && (
        <Modal open title={`${current.verb}: ${plural(selected.length)}`} onClose={() => !busy && setAction(null)}
          footer={<>
            <button type="button" className="dp-btn" disabled={busy} onClick={() => setAction(null)}>Cancel</button>
            <button type="button" className={`dp-btn ${current.danger ? "danger" : "primary"}`} disabled={busy || !ready || !selected.length} onClick={run}>{busy ? "Working…" : current.verb}</button>
          </>}>
          <p style={{ margin: 0 }}>{current.desc}</p>
          {current.tags && (
            <div className="dp-field"><label htmlFor="bulk-tags">Tags (separate with commas)</label><input id="bulk-tags" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="diwali, vip" /></div>
          )}
          {action === "delete" && (
            <div className="dp-field"><label htmlFor="bulk-delete">Type DELETE to confirm</label><input id="bulk-delete" autoFocus value={text} onChange={(e) => setText(e.target.value)} /></div>
          )}
        </Modal>
      )}
    </section>
  );
}
