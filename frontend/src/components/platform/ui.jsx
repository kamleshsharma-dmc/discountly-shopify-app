import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { platformApi } from "../../services/platformApi";
import SearchSelect from "./SearchSelect";
import "./platform.css";

// ---------- formatting ----------
export function money(amount, currency = "INR") {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(amount || 0));
  } catch {
    return `${currency} ${Number(amount || 0).toFixed(2)}`;
  }
}
export const num = (n) => new Intl.NumberFormat().format(Number(n || 0));
export function fmtDate(d, withTime = false) {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "—";
  return withTime ? dt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : dt.toLocaleDateString(undefined, { dateStyle: "medium" });
}
export function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);

export function describeDiscount(kind, cfg = {}, currency = "INR") {
  if (kind === "free_shipping") {
    const c = cfg.shipping?.destination === "countries" ? ` (${(cfg.shipping.countries || []).join(", ")})` : "";
    return `Free shipping${c}`;
  }
  if (kind === "bxgy") {
    const b = cfg.bxgy || {};
    const pct = Number(b.getDiscountPercent ?? 100);
    return `Buy ${b.buyType === "amount" ? money(b.buyValue, currency) : `${b.buyValue || 0} item(s)`}, get ${b.getQuantity || 0} ${pct >= 100 ? "free" : `at ${pct}% off`}`;
  }
  const value = cfg.discountMethod === "fixed" ? `${money(cfg.discountValue, currency)} off` : `${cfg.discountValue || 0}% off`;
  const target = cfg.appliesTo === "products" ? " selected products" : cfg.appliesTo === "collections" ? " selected collections" : " all products";
  const min = cfg.minimumRequirement === "amount" ? `, min. ${money(cfg.minimumRequirementValue, currency)}`
    : cfg.minimumRequirement === "quantity" ? `, min. ${cfg.minimumRequirementValue} items` : "";
  return `${value}${target}${min}`;
}

export function rangeFor(preset, custom = {}) {
  const now = new Date();
  const sod = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  if (preset === "today") return { from: sod(now).toISOString(), to: now.toISOString() };
  if (preset === "7d") return { from: sod(new Date(now - 6 * 864e5)).toISOString(), to: now.toISOString() };
  if (preset === "30d") return { from: sod(new Date(now - 29 * 864e5)).toISOString(), to: now.toISOString() };
  if (preset === "90d") return { from: sod(new Date(now - 89 * 864e5)).toISOString(), to: now.toISOString() };
  if (preset === "custom") {
    return {
      from: custom.from ? new Date(`${custom.from}T00:00:00`).toISOString() : undefined,
      to: custom.to ? new Date(`${custom.to}T23:59:59`).toISOString() : undefined,
    };
  }
  return {};
}

// ---------- small components ----------
const TONES = {
  draft: "", scheduled: "blue", active: "green", paused: "amber", completed: "",
  Draft: "", Scheduled: "blue", Active: "green", Inactive: "amber", Expired: "", Failed: "red",
  queued: "blue", running: "blue", partial: "amber", failed: "red", cancelled: "", success: "green", info: "blue",
};
export function StatusBadge({ status }) {
  if (!status) return null;
  const label = String(status).charAt(0).toUpperCase() + String(status).slice(1).replace(/_/g, " ");
  return <span className={`dp-badge ${TONES[status] || ""}`}>{label}</span>;
}

export function Stats({ items, six = false, three = false }) {
  return (
    <div className={`dp-stats${six ? " six" : three ? " three" : ""}`}>
      {items.map((it) => (it.onClick ? (
        // Clickable stat: card pe click karke detail list kholo
        <button type="button" className="dp-stat is-clickable" key={it.label} onClick={it.onClick} title={it.title || `View ${it.label.toLowerCase()}`}>
          <span>{it.label}</span>
          <strong>{it.value}</strong>
          {it.help && <small>{it.help}</small>}
        </button>
      ) : (
        <div className="dp-stat" key={it.label}>
          <span>{it.label}</span>
          <strong>{it.value}</strong>
          {it.help && <small>{it.help}</small>}
        </div>
      )))}
    </div>
  );
}

export function Banner({ tone = "info", title, children, onClose, action }) {
  return (
    <div className={`dp-banner ${tone}`} role={tone === "critical" ? "alert" : "status"}>
      <div style={{ flex: 1 }}>
        {title && <strong>{title}</strong>}
        {children}
        {action && <div style={{ marginTop: 8 }}>{action}</div>}
      </div>
      {onClose && <button type="button" className="dp-banner-close" onClick={onClose} aria-label="Dismiss">×</button>}
    </div>
  );
}

export function Modal({ open, title, children, onClose, footer, wide = false }) {
  if (!open) return null;
  return (
    <div className="dp-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`dp-modal${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="dp-modal-head">
          <h3>{title}</h3>
          <button type="button" className="dp-banner-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="dp-modal-body">{children}</div>
        {footer && <div className="dp-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="dp-tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} className={`dp-tab${value === t.id ? " is-active" : ""}`} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function DateRange({ value, onChange, allowAll = true }) {
  const [custom, setCustom] = useState({ from: "", to: "" });
  const emit = (preset, c = custom) => onChange({ preset, ...rangeFor(preset, c) });
  return (
    <>
      <SearchSelect value={value} onChange={(v) => emit(v)} ariaLabel="Date range" searchPlaceholder="Search range…"
        options={[
          ...(allowAll ? [{ value: "all", label: "All time" }] : []),
          { value: "today", label: "Today" },
          { value: "7d", label: "Last 7 days" },
          { value: "30d", label: "Last 30 days" },
          { value: "90d", label: "Last 90 days" },
          { value: "custom", label: "Custom range" },
        ]} />
      {value === "custom" && (
        <>
          <input type="date" aria-label="From" value={custom.from} onChange={(e) => { const c = { ...custom, from: e.target.value }; setCustom(c); emit("custom", c); }} />
          <input type="date" aria-label="To" value={custom.to} onChange={(e) => { const c = { ...custom, to: e.target.value }; setCustom(c); emit("custom", c); }} />
        </>
      )}
    </>
  );
}

/** Dependency-free trend chart (har line apne max par scaled) */
export function TrendChart({ rows = [], series, height = 190 }) {
  if (!rows.length) return <p className="dp-empty">No orders in this period.</p>;
  const width = 680;
  const pad = { l: 6, r: 6, t: 10, b: 22 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const colors = ["#6258d8", "#e3a008", "#1f9d6b"];
  const x = (i) => pad.l + (rows.length === 1 ? w / 2 : (i / (rows.length - 1)) * w);
  const tick = Math.ceil(rows.length / 7);
  return (
    <div>
      <div className="dp-legend">{series.map((s, i) => <span key={s.key}><i style={{ background: colors[i] }} />{s.label}</span>)}</div>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Trend chart">
        <line x1={pad.l} x2={width - pad.r} y1={pad.t + h} y2={pad.t + h} stroke="currentColor" opacity="0.15" />
        {series.map((s, si) => {
          const max = Math.max(1, ...rows.map((r) => Number(r[s.key]) || 0));
          const pts = rows.map((r, i) => `${x(i)},${pad.t + h - ((Number(r[s.key]) || 0) / max) * h}`).join(" ");
          return <polyline key={s.key} points={pts} fill="none" stroke={colors[si]} strokeWidth="2.2" strokeLinejoin="round" />;
        })}
        {rows.map((r, i) => (i % tick === 0 ? <text key={r.date} x={x(i)} y={height - 5} fontSize="10" textAnchor="middle" fill="currentColor" opacity="0.55">{r.date.slice(5)}</text> : null))}
      </svg>
      <p className="dp-muted" style={{ margin: 0 }}>Each line is scaled to its own maximum so the trends can be compared.</p>
    </div>
  );
}

/**
 * Bulk job ka live progress + imaandaar result: sab success hon tabhi "success";
 * warna failed records, har ek ka reason, aur eligible failures ka Retry.
 */
export function JobProgress({ jobId, onDone, onDismiss }) {
  const [currentId, setCurrentId] = useState(jobId);
  const [data, setData] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const doneFor = useRef(null);

  useEffect(() => { setCurrentId(jobId); setData(null); }, [jobId]);
  useEffect(() => {
    if (!currentId) return undefined;
    let stop = false;
    let timer;
    const tick = async () => {
      try {
        const d = await platformApi.job(currentId);
        if (stop) return;
        setData(d);
        if (["queued", "running"].includes(d.job.status)) timer = setTimeout(tick, 1500);
        else if (doneFor.current !== currentId) { doneFor.current = currentId; onDone?.(d.job); }
      } catch {
        if (!stop) timer = setTimeout(tick, 3000);
      }
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  if (!currentId || !data) return null;
  const { job, items } = data;
  const done = job.succeeded + job.failed;
  const pct = job.total ? Math.round((done / job.total) * 100) : 100;
  const failed = items.filter((i) => i.status === "failed");
  const retryable = failed.filter((i) => i.retryable).length;

  if (["queued", "running"].includes(job.status)) {
    return (
      <Banner tone="info" title={`${job.label} — ${job.status === "queued" ? "starting" : "in progress"}`}>
        <div className="dp-progress"><div style={{ width: `${pct}%` }} /></div>
        <span>{done} of {job.total} processed · {job.succeeded} succeeded · {job.failed} failed. This runs in the background — you can keep working.</span>
      </Banner>
    );
  }

  async function retry() {
    setRetrying(true);
    try {
      const out = await platformApi.retryJob(job.id);
      setData(null);
      setCurrentId(out.job.id);
    } catch (e) {
      alert(e.message);
    } finally {
      setRetrying(false);
    }
  }

  const tone = job.status === "completed" ? "success" : job.status === "partial" ? "warning" : job.status === "cancelled" ? "info" : "critical";
  const title = job.status === "completed"
    ? `${job.label}: all ${job.total} record(s) succeeded`
    : job.status === "cancelled" ? `${job.label} was cancelled after ${done} of ${job.total}`
      : `${job.label}: ${job.succeeded} of ${job.total} succeeded, ${job.failed} failed`;

  return (
    <Banner tone={tone} title={title} onClose={onDismiss}>
      {job.params?.ineligible > 0 && <div>{job.params.ineligible} selected code(s) were skipped because their current status doesn’t allow this action.</div>}
      {job.params?.error && <div>{job.params.error}</div>}
      {failed.length > 0 && (
        <div style={{ marginTop: 8, display: "grid", gap: 8 }}>
          <div className="dp-table-wrap" style={{ background: "var(--admin-surface)" }}>
            <table className="dp-table">
              <thead><tr><th>Code</th><th>Influencer</th><th>Reason</th><th>Retry</th></tr></thead>
              <tbody>
                {failed.slice(0, 50).map((i) => (
                  <tr key={i.id}><td><code>{i.label}</code></td><td>{i.influencer_name || "—"}</td><td>{i.error}</td><td>{i.retryable ? "Eligible" : "Fix first"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="dp-actions">
            {retryable > 0 && <button type="button" className="dp-btn primary small" onClick={retry} disabled={retrying}>{retrying ? "Retrying…" : `Retry ${retryable} eligible failure(s)`}</button>}
            <Link className="dp-btn small" to={`/jobs/${job.id}`}>Full job details</Link>
          </div>
        </div>
      )}
    </Banner>
  );
}

/** Search + multi-select picker (products / collections / segments) */
export function MultiPicker({ label, placeholder, selected = [], onChange, load, help }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try { const list = await load(query); if (!cancelled) setOptions(list); } catch { if (!cancelled) setOptions([]); }
      if (!cancelled) setLoading(false);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [query, open, load]);
  const available = options.filter((o) => !selected.some((s) => s.id === o.id));
  return (
    <div className="dp-field">
      {label && <label>{label}</label>}
      <div className="dp-picker">
        <input className="dp-input" value={query} placeholder={placeholder} onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 180)} />
        {open && (
          <ul className="dp-picker-list">
            {loading && <li className="dp-muted" style={{ padding: 8 }}>Loading…</li>}
            {!loading && available.length === 0 && <li className="dp-muted" style={{ padding: 8 }}>No results</li>}
            {!loading && available.map((o) => (
              <li key={o.id}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange([...selected, { id: o.id, title: o.title }]); setQuery(""); }}>
                  {o.image && <img src={o.image} alt="" />}
                  <span>{o.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selected.length > 0 && (
        <div className="dp-tags">
          {selected.map((s) => (
            <span className="dp-tag" key={s.id}>{s.title || s.id}<button type="button" onClick={() => onChange(selected.filter((x) => x.id !== s.id))} aria-label={`Remove ${s.title}`}>×</button></span>
          ))}
        </div>
      )}
      {help && <small>{help}</small>}
    </div>
  );
}

export function Choice({ options, value, onChange, name }) {
  return (
    <div className="dp-choice-group" role="radiogroup">
      {options.map((o) => (
        <label key={o.value} className={`dp-choice${value === o.value ? " is-on" : ""}`}>
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}
