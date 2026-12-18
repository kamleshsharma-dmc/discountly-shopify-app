import { useState } from "react";
import { Link } from "react-router-dom";
import { platformApi, qs, useApi } from "../../../services/platformApi";
import SearchSelect from "../SearchSelect";
import { Banner, DateRange, Stats, StatusBadge, TrendChart, fmtDate, money, num, rangeFor } from "../ui";

/**
 * Campaign-centric dashboard (blueprint section 6). Purana Shopify discount overview iske neeche
 * waise hi dikhta hai — foundation retain hai.
 */
export default function CampaignDashboard() {
  const [range, setRange] = useState({ preset: "30d", ...rangeFor("30d") });
  const [campaignId, setCampaignId] = useState("");
  const [status, setStatus] = useState("");
  const campaigns = useApi("campaigns");
  const { data, loading, error, reload } = useApi(`reports/dashboard${qs({ from: range.from, to: range.to, campaignId, status })}`);
  const currency = data?.currency || "INR";
  const s = data?.summary || {};
  const a = data?.alerts || {};

  const alertItems = [];
  (a.endingSoon || []).forEach((c) => alertItems.push(<>Campaign <Link className="dp-link" to={`/campaigns/${c.id}`}>{c.name}</Link> ends {fmtDate(c.ends_at, true)}.</>));
  if (a.failedCodes) alertItems.push(<>{a.failedCodes} code(s) failed to publish. <Link className="dp-link" to="/codes">Review failed codes</Link></>);
  (a.failedJobs || []).forEach((j) => alertItems.push(<>Bulk {j.job_type} had {j.failed} of {j.total} failures. <Link className="dp-link" to={`/jobs/${j.id}`}>View & retry</Link></>));
  if ((a.zeroUsage || []).length) alertItems.push(<>{a.zeroUsage.length} active code(s) have no orders after 3+ days (e.g. {a.zeroUsage.slice(0, 3).map((z) => z.code).join(", ")}).</>);
  (a.staleDrafts || []).forEach((c) => alertItems.push(<>Draft <Link className="dp-link" to={`/campaigns/${c.id}`}>{c.name}</Link> hasn’t been launched for over a week.</>));

  return (
    <section className="dp-page" style={{ marginBottom: 24 }}>
      <div className="dp-page-header">
        <div><h2>Campaign overview</h2><p>All amounts in {currency}. Totals reconcile with the order records in Reports.</p></div>
        <div className="dp-actions"><Link className="dp-btn primary" to="/campaigns/new">+ Create campaign</Link></div>
      </div>
      <div className="dp-card">
        <div className="dp-toolbar" style={{ margin: 0 }}>
          <DateRange value={range.preset} onChange={setRange} />
          <SearchSelect value={campaignId} onChange={setCampaignId} ariaLabel="Campaign" allLabel="All campaigns" searchPlaceholder="Search campaigns…"
            options={(campaigns.data?.campaigns || []).map((c) => ({ value: c.id, label: c.name }))} />
          <SearchSelect value={status} onChange={setStatus} ariaLabel="Status" allLabel="Any status" searchPlaceholder="Search status…"
            options={["draft", "scheduled", "active", "paused", "completed"].map((x) => ({ value: x, label: x }))} />
          <button type="button" className="dp-btn" onClick={reload} disabled={loading}>Refresh</button>
        </div>
      </div>
      {error && <Banner tone="critical">{error}</Banner>}

      <Stats items={[
        { label: "Total campaigns", value: num(s.total_campaigns) },
        { label: "Active campaigns", value: num(s.active_campaigns) },
        { label: "Influencers", value: num(s.total_influencers) },
        { label: "Active discount codes", value: `${num(s.active_codes)} / ${num(s.total_codes)}` },
      ]} />
      <Stats items={[
        { label: "Orders", value: num(s.orders), help: "Non-cancelled orders that used a Discountly code" },
        { label: "Revenue generated", value: money(s.revenue, currency), help: "Net sales after discounts & refunds, excl. tax/shipping" },
        { label: "Total discount given", value: money(s.discount, currency), help: "Discount from Discountly codes" },
        { label: "Commission", value: money(s.commission, currency), help: "From each code’s commission rule" },
      ]} />

      {(alertItems.length > 0 || (data?.notifications || []).length > 0) && (
        <div className="dp-card">
          <div className="dp-card-header">
            <h3>Needs attention</h3>
            {(data?.notifications || []).length > 0 && (
              <button type="button" className="dp-link" onClick={async () => { await platformApi.notificationsRead(); reload(); }}>Mark notifications read</button>
            )}
          </div>
          {alertItems.length > 0 && <ul className="dp-alert-list">{alertItems.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          {(data?.notifications || []).map((n) => (
            <div key={n.id} style={{ marginTop: 10 }}>
              <Banner tone={n.kind === "job_failed" ? "warning" : "info"} title={n.title}
                onClose={async () => { await platformApi.notificationsRead(n.id); reload(); }}
                action={n.link ? <Link className="dp-btn small" to={n.link}>Open</Link> : null}>
                {n.message}
              </Banner>
            </div>
          ))}
        </div>
      )}

      <div className="dp-grid-2">
        <div className="dp-card"><h3>Trends</h3><TrendChart rows={data?.trends || []} series={[{ key: "revenue", label: "Revenue" }, { key: "orders", label: "Orders" }, { key: "discount", label: "Discount" }]} /></div>
        <div className="dp-card">
          <h3>Top influencers</h3>
          {(data?.topInfluencers || []).length === 0 && <p className="dp-muted">No attributed orders in this period.</p>}
          {(data?.topInfluencers || []).map((i) => (
            <div className="dp-list-row" key={i.id}>
              <div><Link className="dp-link" to={`/influencer/${i.id}`}>{i.name}</Link><div className="dp-muted">{num(i.orders)} orders</div></div>
              <strong style={{ color: "var(--admin-text)" }}>{money(i.revenue, currency)}</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="dp-card">
        <div className="dp-card-header"><h3>Campaign performance</h3><Link className="dp-link" to="/reports">Full report →</Link></div>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead><tr><th>Campaign</th><th>Status</th><th className="num">Influencers</th><th className="num">Codes</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th></tr></thead>
            <tbody>
              {(data?.campaigns || []).length === 0 && <tr><td colSpan={7} className="dp-empty">No campaigns yet. <Link className="dp-link" to="/campaigns/new">Create one</Link></td></tr>}
              {(data?.campaigns || []).map((c) => (
                <tr key={c.id}><td><Link className="dp-link" to={`/campaigns/${c.id}`}>{c.name}</Link></td><td><StatusBadge status={c.status} /></td><td className="num">{num(c.influencers)}</td><td className="num">{num(c.codes)}</td><td className="num">{num(c.orders)}</td><td className="num">{money(c.revenue, currency)}</td><td className="num">{money(c.discount, currency)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dp-card">
        <div className="dp-card-header"><h3>Discount code performance</h3><Link className="dp-link" to="/codes">All codes →</Link></div>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead><tr><th>Code</th><th>Influencer</th><th>Campaign</th><th>Status</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th></tr></thead>
            <tbody>
              {(data?.codes || []).map((c) => (
                <tr key={c.id}><td><code>{c.code}</code></td><td>{c.influencer_name}</td><td>{c.campaign_name || "—"}</td><td><StatusBadge status={c.status} /></td><td className="num">{num(c.orders)}</td><td className="num">{money(c.revenue, currency)}</td><td className="num">{money(c.discount, currency)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <h3 style={{ margin: "8px 0 0", color: "var(--admin-text)" }}>Shopify discount overview</h3>
    </section>
  );
}
