import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { download, platformApi, qs, useApi } from "../../../services/platformApi";
import SearchSelect from "../SearchSelect";
import { Banner, DateRange, JobProgress, Stats, StatusBadge, Tabs, TrendChart, fmtDate, money, num } from "../ui";
import { useStaff } from "../useStaff";

const TABS = [
  { id: "campaigns", label: "Campaign performance" },
  { id: "influencers", label: "Influencer performance" },
  { id: "codes", label: "Discount performance" },
];

export default function ReportsPage() {
  const staff = useStaff();
  const currency = staff?.currency || "INR";
  const [params] = useSearchParams();
  const [tab, setTab] = useState(TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "campaigns");
  const [range, setRange] = useState({ preset: "all" });
  const [campaignId, setCampaignId] = useState("");
  const [status, setStatus] = useState("");
  const [jobId, setJobId] = useState(null);
  const campaigns = useApi("campaigns");
  const f = { from: range.from, to: range.to, campaignId, status: tab === "campaigns" ? status : undefined, codeStatus: tab === "codes" ? status : undefined };
  const report = useApi(`reports/${tab}${qs(f)}`);
  const summary = useApi(`reports/summary${qs(f)}`);
  const trends = useApi(`reports/trends${qs(f)}`);
  const s = summary.data?.summary || {};
  const rows = report.data?.rows || [];
  const statuses = tab === "campaigns" ? ["draft", "scheduled", "active", "paused", "completed"] : tab === "codes" ? ["Draft", "Scheduled", "Active", "Inactive", "Expired", "Failed"] : [];

  async function importOrders() {
    try { const out = await platformApi.importOrders(); setJobId(out.job.id); } catch (e) { alert(e.message); }
  }

  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div><h2>Reports</h2><p>Campaign-wise, influencer-wise and code-wise performance.</p></div>
        {["admin", "owner"].includes(staff?.role) && <button type="button" className="dp-btn" onClick={importOrders}>Import past orders</button>}
      </div>
      {jobId && <JobProgress jobId={jobId} onDone={() => { report.reload(); summary.reload(); trends.reload(); }} onDismiss={() => setJobId(null)} />}
      <Banner tone="info">
        <b>Orders</b> = non-cancelled orders that used a Discountly code. <b>Revenue</b> = net sales after discounts and refunds, excluding tax and shipping, in {currency}.
        <b> Discount</b> = amount given by Discountly codes. New orders arrive through webhooks; “Import past orders” backfills the last 60 days.
      </Banner>
      <div className="dp-card">
        <div className="dp-toolbar" style={{ margin: 0 }}>
          <DateRange value={range.preset} onChange={setRange} />
          <SearchSelect value={campaignId} onChange={setCampaignId} ariaLabel="Campaign" allLabel="All campaigns" searchPlaceholder="Search campaigns…"
            options={(campaigns.data?.campaigns || []).map((c) => ({ value: c.id, label: c.name }))} />
          {statuses.length > 0 && (
            <SearchSelect value={status} onChange={setStatus} ariaLabel="Status" allLabel="Any status" searchPlaceholder="Search status…"
              options={statuses.map((x) => ({ value: x, label: x }))} />
          )}
        </div>
      </div>
      <Stats items={[
        { label: "Orders", value: num(s.orders) },
        { label: "Revenue", value: money(s.revenue, currency) },
        { label: "Discount given", value: money(s.discount, currency) },
        { label: "Commission", value: money(s.commission, currency) },
      ]} />
      <div className="dp-card"><h3>Revenue, orders and discount over time</h3><TrendChart rows={trends.data?.rows || []} series={[{ key: "revenue", label: "Revenue" }, { key: "orders", label: "Orders" }, { key: "discount", label: "Discount" }]} /></div>
      <div className="dp-card">
        <div className="dp-card-header">
          <Tabs tabs={TABS} value={tab} onChange={(t) => { setTab(t); setStatus(""); }} />
          <button type="button" className="dp-btn" onClick={() => download(`reports/${tab}${qs({ ...f, format: "csv" })}`, `${tab}-report.csv`).catch((e) => alert(e.message))}>Export CSV</button>
        </div>
        {report.error && <p className="dp-error-text">{report.error}</p>}
        <div className="dp-table-wrap">
          <table className="dp-table">
            {tab === "campaigns" && (
              <>
                <thead><tr><th>Campaign</th><th>Status</th><th>Runs</th><th className="num">Influencers</th><th className="num">Codes</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th><th className="num">Commission</th></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.id}><td><Link className="dp-link" to={`/campaigns/${r.id}`}>{r.name}</Link></td><td><StatusBadge status={r.status} /></td><td className="muted">{fmtDate(r.starts_at)} → {r.ends_at ? fmtDate(r.ends_at) : "—"}</td><td className="num">{num(r.influencers)}</td><td className="num">{num(r.active_codes)}/{num(r.codes)}</td><td className="num">{num(r.orders)}</td><td className="num">{money(r.revenue, currency)}</td><td className="num">{money(r.discount, currency)}</td><td className="num">{money(r.commission, currency)}</td></tr>)}</tbody>
              </>
            )}
            {tab === "influencers" && (
              <>
                <thead><tr><th>Influencer</th><th>Platform</th><th className="num">Campaigns</th><th className="num">Codes</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th><th className="num">Commission</th></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.id}><td><Link className="dp-link" to={`/influencer/${r.id}`}>{r.name}</Link></td><td className="muted">{r.platform || "—"}{r.handle ? ` · @${r.handle}` : ""}</td><td className="num">{num(r.campaigns)}</td><td className="num">{num(r.codes)}</td><td className="num">{num(r.orders)}</td><td className="num">{money(r.revenue, currency)}</td><td className="num">{money(r.discount, currency)}</td><td className="num">{money(r.commission, currency)}</td></tr>)}</tbody>
              </>
            )}
            {tab === "codes" && (
              <>
                <thead><tr><th>Code</th><th>Influencer</th><th>Campaign</th><th>Status</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discount</th><th>Last order</th></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.id}><td><code>{r.code}</code></td><td>{r.influencer_name}</td><td>{r.campaign_id ? <Link className="dp-link" to={`/campaigns/${r.campaign_id}`}>{r.campaign_name}</Link> : r.campaign_name || "—"}</td><td><StatusBadge status={r.status} /></td><td className="num">{num(r.orders)}</td><td className="num">{money(r.revenue, currency)}</td><td className="num">{money(r.discount, currency)}</td><td className="muted">{fmtDate(r.last_order_at)}</td></tr>)}</tbody>
              </>
            )}
          </table>
          {!report.loading && rows.length === 0 && <p className="dp-empty">No data for these filters.</p>}
        </div>
      </div>
    </section>
  );
}
