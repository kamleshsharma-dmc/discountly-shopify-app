import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { platformApi, useApi } from "../../../services/platformApi";
import { Banner, Stats, StatusBadge, fmtDate, money, num } from "../ui";
import { useStaff } from "../useStaff";
import SearchSelect from "../SearchSelect";
import { isSafeAvatar } from "../../influencer/avatarImage";

const PAGE_SIZE = 5;

/** Influencer profile: saare campaigns, codes aur performance ek hi screen par */
export default function InfluencerProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const staff = useStaff();
  const currency = staff?.currency || "INR";
  const { data, loading, error, reload } = useApi(`influencers/${id}/profile`);
  const [busy, setBusy] = useState(false);
  const [campaignFilter, setCampaignFilter] = useState("");
  const [page, setPage] = useState(1);
  if (loading && !data) return <section className="dp-page"><div className="dp-card dp-empty">Loading profile…</div></section>;
  if (error) return <section className="dp-page"><Banner tone="critical">{error}</Banner></section>;
  const { influencer: inf, stats: allStats, codes: allCodes, orders: allOrders } = data;

  // Campaign filter: dropdown options, filtered rows aur cards ke totals
  const campaignOptions = [...new Map(allCodes.filter((c) => c.campaign_id).map((c) => [String(c.campaign_id), c.campaign_name || "Untitled campaign"])).entries()];
  const filterOn = Boolean(campaignFilter);
  const codes = filterOn ? allCodes.filter((c) => String(c.campaign_id) === campaignFilter) : allCodes;
  const orders = filterOn ? allOrders.filter((o) => String(o.campaign_id) === campaignFilter) : allOrders;
  const sum = (key) => codes.reduce((t, c) => t + Number(c[key] || 0), 0);
  const stats = filterOn
    ? { orders: sum("orders"), revenue: sum("revenue"), discount: sum("discount"), commission: sum("commission") }
    : allStats;

  // Campaigns & codes table ki pagination
  const pages = Math.max(1, Math.ceil(codes.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const pageCodes = codes.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const isAdmin = ["admin", "owner"].includes(staff?.role);
  const portalLink = inf.portalToken ? `${window.location.origin}/portal/${inf.portalToken}` : null;

  async function portal(body) {
    setBusy(true);
    try { await platformApi.setPortal(inf._id, body); reload(); } catch (e) { alert(e.message); }
    setBusy(false);
  }

  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div>
          <button type="button" className="dp-link" onClick={() => navigate("/influencer")}>← Influencers</button>
          <div className="inf-profile-head">
            <div className="inf-profile-avatar">
              {isSafeAvatar(inf.avatar)
                ? <img src={inf.avatar} alt={`${inf.name} profile photo`} />
                : <span>{String(inf.name || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase()}</span>}
            </div>
            <div>
              <div className="dp-title-row"><h2>{inf.name}</h2><span className={`dp-badge ${inf.status === "Active" ? "green" : "amber"}`}>{inf.status}</span></div>
              <p>{[inf.platform, inf.handle && `@${inf.handle}`, inf.email, inf.contactNumber].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
        </div>
      </div>
      <Stats items={[
        { label: "Campaigns", value: num(filterOn ? 1 : campaignOptions.length) },
        { label: "Orders", value: num(stats.orders) },
        { label: "Revenue generated", value: money(stats.revenue, currency) },
        { label: "Discount used", value: money(stats.discount, currency), help: `Commission earned: ${money(stats.commission, currency)}` },
      ]} />
      <div className="dp-grid-2 dp-grid-aside">
        <div className="dp-card">
          <div className="dp-card-header" style={{ alignItems: "flex-start" }}>
            <div>
              <h3>Campaigns & codes</h3>
              <p className="dp-sub" style={{ marginBottom: 0 }}>Every campaign this influencer is part of, with their code and its performance.</p>
            </div>
            {campaignOptions.length > 0 && (
              <div className="dp-toolbar" style={{ marginBottom: 0, marginLeft: "auto" }}>
                <SearchSelect value={campaignFilter} onChange={(v) => { setCampaignFilter(v); setPage(1); }} ariaLabel="Filter by campaign"
                  allLabel="All campaigns" searchPlaceholder="Search campaigns…"
                  options={campaignOptions.map(([cid, name]) => ({ value: cid, label: name }))} />
              </div>
            )}
          </div>
          <div className="dp-table-wrap">
            <table className="dp-table">
              <thead><tr><th>Campaign</th><th>Code</th><th>Status</th><th>Commission</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th><th className="num">Earned</th></tr></thead>
              <tbody>
                {codes.length === 0 && <tr><td colSpan={8} className="dp-empty">{filterOn ? "No codes in this campaign." : "Not part of any campaign yet."}</td></tr>}
                {pageCodes.map((c) => (
                  <tr key={c.id}>
                    <td>{c.campaign_id ? <Link className="dp-link" to={`/campaigns/${c.campaign_id}?influencer=${inf._id}`}>{c.campaign_name}</Link> : <span>{c.campaign_name || "—"}</span>}
                      <div className="muted" style={{ whiteSpace: "nowrap" }}>{c.starts_at ? `${fmtDate(c.starts_at)} → ${c.ends_at ? fmtDate(c.ends_at) : "no end"}` : ""}</div></td>
                    <td><code>{c.code}</code></td>
                    <td><StatusBadge status={c.status} /></td>
                    <td>{c.commission_type === "percentage" ? `${c.commission_value}%` : c.commission_type === "fixed_per_order" ? `${money(c.commission_value, currency)}/order` : "—"}</td>
                    <td className="num">{num(c.orders)}</td><td className="num">{money(c.revenue, currency)}</td>
                    <td className="num">{money(c.discount, currency)}</td><td className="num">{money(c.commission, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="dp-pagination">
              <span>{num(codes.length)} codes</span>
              <span className="dp-actions">
                <button type="button" className="dp-btn small" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
                Page {currentPage} of {pages}
                <button type="button" className="dp-btn small" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Next</button>
              </span>
            </div>
          )}
        </div>
        <div className="dp-page" style={{ gap: 18 }}>
          <div className="dp-card">
            <h3>Profile</h3>
            <dl className="dp-review" style={{ gridTemplateColumns: "88px minmax(0, 1fr)", marginTop: 10 }}>
              <dt>Email</dt><dd>{inf.email}</dd>
              <dt>Mobile</dt><dd>{inf.contactNumber || "—"}</dd>
              <dt>Platform</dt><dd>{inf.platform || "—"}{inf.handle ? ` · @${inf.handle}` : ""}</dd>
              <dt>Profile</dt><dd>{inf.profileUrl ? <a className="dp-link" href={inf.profileUrl} target="_blank" rel="noreferrer">{inf.profileUrl}</a> : "—"}</dd>
              <dt>Notes</dt><dd>{inf.notes || "—"}</dd>
              <dt>Added</dt><dd>{fmtDate(inf.createdAt)}</dd>
            </dl>
            <p className="dp-muted" style={{ marginBottom: 0 }}>Edit these details from the influencer list.</p>
          </div>
          <div className="dp-card">
            <div className="dp-card-header"><h3>Influencer portal</h3><span className={`dp-badge ${inf.portalEnabled ? "green" : ""}`}>{inf.portalEnabled ? "On" : "Off"}</span></div>
            <p className="dp-sub">A private, read-only page where the influencer sees their codes, orders, sales and commission. No customer details are shown.</p>
            {inf.portalEnabled && portalLink && (
              <div className="dp-field">
                <input readOnly value={portalLink} onFocus={(e) => e.target.select()} />
                <button type="button" className="dp-btn small" onClick={() => navigator.clipboard?.writeText(portalLink)}>Copy link</button>
              </div>
            )}
            {isAdmin ? (
              <div className="dp-actions" style={{ marginTop: 10 }}>
                <button type="button" className="dp-btn" disabled={busy} onClick={() => portal({ enabled: !inf.portalEnabled })}>{inf.portalEnabled ? "Turn off portal" : "Turn on portal"}</button>
                {inf.portalEnabled && <button type="button" className="dp-btn small" disabled={busy} onClick={() => portal({ enabled: true, regenerate: true })}>New link (old one stops working)</button>}
              </div>
            ) : <p className="dp-muted">Only admins can manage portal access.</p>}
          </div>
        </div>
      </div>
      <div className="dp-card">
        <h3>Recent orders</h3>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead><tr><th>Order</th><th>Date</th><th>Campaign</th><th>Code</th><th className="num">Revenue</th><th className="num">Discount</th><th>Status</th></tr></thead>
            <tbody>
              {orders.length === 0 && <tr><td colSpan={7} className="dp-empty">{filterOn ? "No orders in this campaign yet." : "No orders have used this influencer’s codes yet."}</td></tr>}
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>{o.order_number}</td><td className="muted">{fmtDate(o.order_date)}</td><td>{o.campaign_name || "—"}</td><td><code>{o.coupon_code}</code></td>
                  <td className="num">{money(o.net_sales ?? o.order_value, o.shop_currency || o.currency)}</td>
                  <td className="num">{money(o.discount_amount, o.shop_currency || o.currency)}</td>
                  <td>{o.cancelled_at || o.order_status === "Cancelled" ? <span className="dp-badge red">Cancelled</span> : <span className="muted">{o.financial_status}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
