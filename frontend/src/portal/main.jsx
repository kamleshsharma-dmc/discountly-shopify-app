import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../layout.css";
import "../components/platform/platform.css";

// Influencer portal: public, read-only. Sirf token wale influencer ke codes + aggregated performance.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");

const money = (n, c) => {
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency: c, maximumFractionDigits: 2 }).format(Number(n || 0)); }
  catch { return `${c} ${Number(n || 0).toFixed(2)}`; }
};
const date = (d) => (d ? new Date(d).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—");
const TONE = { Active: "green", Scheduled: "blue", Inactive: "amber", Expired: "" };

function Portal() {
  const token = new URLSearchParams(window.location.search).get("token") || window.location.pathname.split("/").filter(Boolean).pop();
  const [state, setState] = useState({ loading: true });
  const [copied, setCopied] = useState("");

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/portal/${encodeURIComponent(token)}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); setState({ data: d }); })
      .catch((e) => setState({ error: e.message }));
  }, [token]);

  if (state.loading) return <main className="admin-layout" style={wrap}><div className="dp-card dp-empty">Loading…</div></main>;
  if (state.error) return <main className="admin-layout" style={wrap}><div className="dp-banner critical"><div><strong>Link not available</strong>{state.error}</div></div></main>;
  const { influencer, store, currency, totals, codes, recentOrders } = state.data;

  return (
    <main className="admin-layout" style={wrap}>
      <div className="dp-page" style={{ maxWidth: 980, margin: "0 auto" }}>
        <div className="dp-page-header"><div><h2>Hi {influencer.name}</h2><p>Your discount codes and performance with {store}</p></div></div>
        <div className="dp-stats" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
          <div className="dp-stat"><span>Orders</span><strong>{totals.orders}</strong></div>
          <div className="dp-stat"><span>Sales generated</span><strong>{money(totals.revenue, currency)}</strong></div>
          <div className="dp-stat"><span>Commission earned</span><strong>{money(totals.commission, currency)}</strong></div>
        </div>
        <div className="dp-card">
          <h3>Your codes</h3>
          {codes.length === 0 && <p className="dp-muted">No codes have been shared with you yet.</p>}
          {codes.map((c) => (
            <div className="dp-list-row" key={c.code}>
              <div>
                <div className="dp-title-row"><span className="dp-code" style={{ fontSize: 17 }}>{c.code}</span><span className={`dp-badge ${TONE[c.status] || ""}`}>{c.status}</span></div>
                <div className="dp-muted" style={{ marginTop: 4 }}>{c.campaign} · {c.offer} · {date(c.starts_at)} → {c.ends_at ? date(c.ends_at) : "no end date"}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ color: "var(--admin-text)" }}>{c.orders} orders · {money(c.revenue, currency)}</div>
                <div className="dp-muted">{money(c.commission, currency)} commission</div>
                <button type="button" className="dp-btn small" style={{ marginTop: 6 }} onClick={() => { navigator.clipboard?.writeText(c.code); setCopied(c.code); }}>{copied === c.code ? "Copied" : "Copy code"}</button>
              </div>
            </div>
          ))}
        </div>
        <div className="dp-card">
          <h3>Recent orders</h3>
          <div className="dp-table-wrap">
            <table className="dp-table">
              <thead><tr><th>Order</th><th>Date</th><th>Code</th><th className="num">Sale</th></tr></thead>
              <tbody>
                {recentOrders.length === 0 && <tr><td colSpan={4} className="dp-empty">No orders yet — share your code!</td></tr>}
                {recentOrders.map((o, i) => (
                  <tr key={i}><td>{o.order_number}</td><td className="muted">{date(o.order_date)}</td><td><code>{o.coupon_code}</code></td>
                    <td className="num">{o.cancelled_at || o.order_status === "Cancelled" ? "Cancelled" : money(o.sale, currency)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="dp-muted" style={{ textAlign: "center" }}>Cancelled orders are not counted. Commission is an estimate until confirmed by {store}.</p>
      </div>
    </main>
  );
}

const wrap = { display: "block", padding: "32px 20px", minHeight: "100vh" };

createRoot(document.getElementById("root")).render(<StrictMode><Portal /></StrictMode>);
