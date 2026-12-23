import { useState } from "react";
import { Link } from "react-router-dom";
import { fmtDate } from "./ui";

const SHOW = 5; // har panel mein kitni rows, baaki "View all" se

const DAY = 24 * 60 * 60 * 1000;
function timeLeft(iso, now) {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "ending now";
  const hours = Math.round(ms / (60 * 60 * 1000));
  if (hours < 24) return `ends in ${hours || 1}h`;
  const days = Math.round(ms / DAY);
  return `ends in ${days} day${days === 1 ? "" : "s"}`;
}
function daysSince(iso, now) {
  return Math.max(1, Math.floor((now - new Date(iso).getTime()) / DAY));
}
const JOB_LABEL = { publish: "Publish", activate: "Activate", deactivate: "Deactivate", delete: "Delete", sync: "Sync", update_rules: "Rule update", import_orders: "Order import" };

// Hide kiye gaye alerts sirf memory mein: page refresh / login par sab wapas dikhte hain
const hidden = { card: false, panels: new Set() };

function Panel({ id, tone, title, count, description, children, more, closing, onDismiss, onClosed }) {
  const active = count > 0;
  if (!active && hidden.panels.has(id)) return null;
  return (
    <div className={`dp-alert-panel ${active ? tone : "ok"}${closing ? " dp-dismissing" : ""}`}
      onAnimationEnd={(e) => { if (closing && e.target === e.currentTarget) onClosed(id); }}>
      <div className="dp-alert-panel-head">
        <h4>{title}</h4>
        {active
          ? <span className={`dp-badge ${tone === "critical" ? "red" : tone === "warning" ? "amber" : "blue"}`}>{count}</span>
          : <button type="button" className="dp-badge green dp-badge-btn" title="Hide this alert" onClick={() => onDismiss(id)}>OK</button>}
      </div>
      {active ? (
        <>
          <p className="dp-muted" style={{ margin: "0 0 6px" }}>{description}</p>
          <ul className="dp-alert-rows">{children}</ul>
          {more}
        </>
      ) : (
        <p className="dp-muted" style={{ margin: 0 }}>Nothing here — all good.</p>
      )}
    </div>
  );
}

/** Dashboard alerts: ending soon, unused codes, failed code operations, campaigns needing attention */
export default function DashboardAlerts({ alerts, loading }) {
  const [now] = useState(() => Date.now()); // render pure rahe
  const [closing, setClosing] = useState({}); // { card: true, ending: true, ... } jo abhi animate ho rahe hain
  const startClose = (key) => setClosing((c) => ({ ...c, [key]: true }));
  const finishClose = (key) => {
    if (key === "card") hidden.card = true; else hidden.panels.add(key);
    setClosing((c) => { const next = { ...c }; delete next[key]; return next; });
  };
  if (!alerts) {
    return loading && !hidden.card ? <div className="dp-card dp-muted">Checking alerts…</div> : null;
  }
  const a = alerts;
  const t = a.thresholds || { endingSoonDays: 7, zeroUsageDays: 3, staleDays: 7 };
  const ending = a.endingSoon || [];
  const unused = a.zeroUsage || [];
  const unusedCount = a.zeroUsageCount ?? unused.length;
  const failedCodes = a.failedCodeList || [];
  const failedCodeCount = a.failedCodes || 0;
  const failedJobs = a.failedJobs || [];
  const attention = a.attentionCampaigns || [];
  const total = ending.length + unusedCount + failedCodeCount + failedJobs.length + attention.length;
  const counts = { ending: ending.length, unused: unusedCount, failed: failedCodeCount + failedJobs.length, attention: attention.length };
  // Saare OK panels hide ho gaye (ya "All clear" click hua) to poora card hide
  const allPanelsHidden = Object.entries(counts).every(([k, n]) => n === 0 && hidden.panels.has(k));
  if (total === 0 && (hidden.card || allPanelsHidden)) return null;
  // Aakhri OK panel hide ho raha ho to poora card animate karke hide karo
  const dismissPanel = (key) => {
    const othersVisible = Object.keys(counts).some((k) => k !== key && !hidden.panels.has(k));
    startClose(total === 0 && !othersVisible ? "card" : key);
  };
  const panel = { onDismiss: dismissPanel, onClosed: finishClose };

  return (
    <div className={`dp-card${closing.card ? " dp-dismissing" : ""}`}
      onAnimationEnd={(e) => { if (closing.card && e.target === e.currentTarget) finishClose("card"); }}>
      <div className="dp-card-header">
        <h3>Alerts</h3>
        {total
          ? <span className="dp-badge amber">{`${total} need${total === 1 ? "s" : ""} attention`}</span>
          : <button type="button" className="dp-badge green dp-badge-btn" title="Hide alerts" onClick={() => startClose("card")}>All clear</button>}
      </div>
      <div className="dp-alert-grid">
        <Panel {...panel} id="ending" closing={!!closing.ending} tone={ending.some((c) => new Date(c.ends_at) - now < DAY) ? "critical" : "warning"}
          title="Campaigns ending soon" count={ending.length}
          description={`Ending in the next ${t.endingSoonDays} days. Their codes stop working automatically.`}>
          {ending.slice(0, SHOW).map((c) => (
            <li key={c.id}>
              <Link className="dp-link" to={`/campaigns/${c.id}`}>{c.name}</Link>
              <span className="dp-muted"> — {timeLeft(c.ends_at, now)} ({fmtDate(c.ends_at, true)}) · {c.active_codes} live code{c.active_codes === 1 ? "" : "s"}</span>
            </li>
          ))}
        </Panel>

        <Panel {...panel} id="unused" closing={!!closing.unused} tone="info" title="Discount codes with no usage" count={unusedCount}
          description={`Live for ${t.zeroUsageDays}+ days without a single order.`}
          more={unusedCount > SHOW && <Link className="dp-link" to="/codes?status=Active">View all {unusedCount} →</Link>}>
          {unused.slice(0, SHOW).map((z) => (
            <li key={z.id}>
              <code>{z.code}</code>
              <span className="dp-muted"> — {z.influencer_name || "Unknown influencer"} · </span>
              <Link className="dp-link" to={`/campaigns/${z.campaign_id}`}>{z.campaign_name}</Link>
              <span className="dp-muted"> · {daysSince(z.live_since, now)} days, 0 orders</span>
            </li>
          ))}
        </Panel>

        <Panel {...panel} id="failed" closing={!!closing.failed} tone="critical" title="Failed code operations" count={failedCodeCount + failedJobs.length}
          description="Codes Shopify rejected and bulk jobs that didn't fully finish."
          more={failedCodeCount > 0 && <Link className="dp-link" to="/codes?status=Failed">Review all {failedCodeCount} failed code{failedCodeCount === 1 ? "" : "s"} →</Link>}>
          {failedJobs.slice(0, SHOW).map((j) => (
            <li key={`job-${j.id}`}>
              <strong>{JOB_LABEL[j.job_type] || j.job_type}</strong>
              <span className="dp-muted"> — {j.failed} of {j.total} failed{j.campaign_name ? ` in ${j.campaign_name}` : ""}, {fmtDate(j.created_at, true)} · </span>
              <Link className="dp-link" to={`/jobs/${j.id}`}>View & retry</Link>
            </li>
          ))}
          {failedCodes.slice(0, Math.max(0, SHOW - failedJobs.length)).map((c) => (
            <li key={`code-${c.id}`}>
              <code>{c.code}</code>
              {c.campaign_id && <span className="dp-muted"> — <Link className="dp-link" to={`/campaigns/${c.campaign_id}`}>{c.campaign_name}</Link></span>}
              {c.last_error && <div className="dp-error-text">{c.last_error.slice(0, 120)}</div>}
            </li>
          ))}
        </Panel>

        <Panel {...panel} id="attention" closing={!!closing.attention} tone="warning" title="Campaigns that need attention" count={attention.length}
          description="Errors, campaigns without live codes, or ones left paused or in draft."
          more={attention.length > SHOW && <Link className="dp-link" to="/campaigns">All campaigns →</Link>}>
          {attention.slice(0, SHOW).map((c) => (
            <li key={c.id}>
              <Link className="dp-link" to={`/campaigns/${c.id}`}>{c.name}</Link>
              <span className="dp-muted"> ({c.status})</span>
              <div className="dp-muted">{(c.reasons || []).join(" · ")}</div>
            </li>
          ))}
        </Panel>
      </div>
    </div>
  );
}
