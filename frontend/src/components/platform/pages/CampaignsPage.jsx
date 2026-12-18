import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { qs, useApi } from "../../../services/platformApi";
import { StatusBadge, Tabs, fmtDate, money, num } from "../ui";
import { useStaff } from "../useStaff";

const TABS = ["all", "draft", "scheduled", "active", "paused", "completed"].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }));

export default function CampaignsPage() {
  const navigate = useNavigate();
  const staff = useStaff();
  const currency = staff?.currency || "INR";
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const { data, loading, error, reload } = useApi(`campaigns${qs({ status: tab === "all" ? "" : tab, search })}`);
  const rows = data?.campaigns || [];

  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div><h2>Campaigns</h2><p>Every influencer code is managed through its parent campaign.</p></div>
        <div className="dp-actions">
          {staff?.role !== "viewer" && <button type="button" className="dp-btn primary" onClick={() => navigate("/campaigns/new")}>+ Create campaign</button>}
        </div>
      </div>
      <div className="dp-card">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        <div className="dp-toolbar" style={{ marginTop: 14 }}>
          <input type="search" placeholder="Search campaigns" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" className="dp-btn" onClick={reload} disabled={loading}>Refresh</button>
        </div>
        {error && <p className="dp-error-text">{error}</p>}
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead>
              <tr>
                <th>Campaign</th><th>Status</th><th>Runs</th><th className="num">Influencers</th><th className="num">Active codes</th>
                <th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th>
              </tr>
            </thead>
            <tbody>
              {loading && !rows.length && <tr><td colSpan={8} className="dp-empty">Loading campaigns…</td></tr>}
              {!loading && !rows.length && (
                <tr><td colSpan={8} className="dp-empty">No campaigns here yet. <Link className="dp-link" to="/campaigns/new">Create your first campaign</Link></td></tr>
              )}
              {rows.map((c) => (
                <tr key={c.id}>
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
    </section>
  );
}
