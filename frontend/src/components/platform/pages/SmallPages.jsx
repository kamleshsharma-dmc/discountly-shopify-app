import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { platformApi, useApi } from "../../../services/platformApi";
import { Banner, JobProgress, StatusBadge, fmtDate } from "../ui";
import CodesTable from "../CodesTable";
import { useStaff } from "../useStaff";

// ---------- Discount Codes (All codes + bulk actions) ----------
export function CodesPage() {
  const staff = useStaff();
  const [params] = useSearchParams();
  const status = params.get("status") || "";
  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div><h2>Discount codes</h2></div>
      </div>
      <CodesTable key={status} initialStatus={status} currency={staff?.currency || "INR"} />
    </section>
  );
}

// ---------- Job detail ----------
export function JobPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const staff = useStaff();
  const { data, loading, error, reload } = useApi(`jobs/${id}`);
  const [busy, setBusy] = useState(false);
  if (loading && !data) return <section className="dp-page"><div className="dp-card dp-empty">Loading…</div></section>;
  if (error) return <section className="dp-page"><Banner tone="critical">{error}</Banner></section>;
  const { job, items } = data;
  const running = ["queued", "running"].includes(job.status);
  const retryable = items.filter((i) => i.status === "failed" && i.retryable).length;

  async function retry() {
    setBusy(true);
    try { const out = await platformApi.retryJob(job.id); navigate(`/jobs/${out.job.id}`); } catch (e) { alert(e.message); }
    setBusy(false);
  }
  async function cancel() {
    setBusy(true);
    try { await platformApi.cancelJob(job.id); reload(); } catch (e) { alert(e.message); }
    setBusy(false);
  }

  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div>
          {job.campaign_id && <Link className="dp-link" to={`/campaigns/${job.campaign_id}`}>← {job.campaign_name || "Campaign"}</Link>}
          <div className="dp-title-row" style={{ marginTop: 6 }}><h2>{job.label}</h2><StatusBadge status={job.status} /></div>
          <p>Started by {job.created_by || "—"} · {fmtDate(job.created_at, true)}{job.params?.retryOf ? " · retry of an earlier job" : ""}</p>
        </div>
        <div className="dp-actions">
          {running && ["admin", "owner"].includes(staff?.role) && <button type="button" className="dp-btn danger" disabled={busy} onClick={cancel}>Cancel job</button>}
          {!running && retryable > 0 && staff?.role !== "viewer" && <button type="button" className="dp-btn primary" disabled={busy} onClick={retry}>Retry {retryable} failure(s)</button>}
        </div>
      </div>
      {running ? <JobProgress jobId={job.id} onDone={reload} /> : (
        <div className="dp-stats">
          {[["Total", job.total], ["Succeeded", job.succeeded], ["Failed", job.failed], ["Finished", fmtDate(job.finished_at, true)]].map(([l, v]) => (
            <div className="dp-stat" key={l}><span>{l}</span><strong style={{ fontSize: l === "Finished" ? 15 : undefined }}>{v}</strong></div>
          ))}
        </div>
      )}
      {job.params?.error && <Banner tone="critical">{job.params.error}</Banner>}
      <div className="dp-card">
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead><tr><th>Code</th><th>Influencer</th><th>Result</th><th>Reason</th><th>Retry</th></tr></thead>
            <tbody>
              {items.length === 0 && <tr><td colSpan={5} className="dp-empty">No per-code records for this job.</td></tr>}
              {items.map((i) => (
                <tr key={i.id}>
                  <td><code>{i.label}</code></td><td>{i.influencer_name || "—"}</td>
                  <td><StatusBadge status={i.status === "success" ? "success" : i.status === "failed" ? "failed" : i.status} /></td>
                  <td>{i.error || "—"}</td><td>{i.status === "failed" ? (i.retryable ? "Eligible" : "Fix first") : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
