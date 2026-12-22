import { useEffect, useMemo, useState } from "react";
import { platformApi } from "../../services/platformApi";

const COMMISSION = [
  { value: "none", label: "No commission" },
  { value: "percentage", label: "% of revenue" },
  { value: "fixed_per_order", label: "Fixed per order" },
];
const COMMISSION_SET = COMMISSION.filter((c) => c.value !== "none");
const NO_COMMISSION = { commissionType: "none", commissionValue: 0 };

function describeCommission(v, currency) {
  if (!v.commissionType || v.commissionType === "none") return "No commission";
  if (v.commissionType === "percentage") return `${Number(v.commissionValue) || 0}% of revenue`;
  return `${currency} ${Number(v.commissionValue) || 0} per order`;
}

/**
 * value: [{ influencerId, commissionType, commissionValue }]
 * excludeIds: jo pehle se campaign mein hain
 */
export default function InfluencerSelector({ value, onChange, excludeIds = [], currency = "INR", defaults }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [def, setDef] = useState({
    commissionType: defaults?.commissionType && defaults.commissionType !== "none" ? defaults.commissionType : "percentage",
    commissionValue: defaults?.commissionValue || 0,
  });
  // Commission on/off: on agar default ya kisi selected row pe commission set hai
  const [withCommission, setWithCommission] = useState(
    (defaults?.commissionType && defaults.commissionType !== "none") || value.some((v) => v.commissionType && v.commissionType !== "none")
  );
  const rowDef = withCommission ? def : NO_COMMISSION;

  // loading pehle se true hai; list ek baar load hoti hai
  useEffect(() => {
    let alive = true;
    platformApi.influencers()
      .then((d) => d.influencers || [])
      .catch(() => [])
      .then((items) => { if (alive) { setList(items); setLoading(false); } });
    return () => { alive = false; };
  }, []);

  const selectedIds = value.map((v) => v.influencerId);
  const visible = useMemo(() => {
    const s = search.trim().toLowerCase();
    return list
      .filter((i) => !excludeIds.includes(i._id))
      .filter((i) => showInactive || i.status === "Active" || selectedIds.includes(i._id))
      .filter((i) => !s || [i.name, i.email, i.handle, i.platform].some((x) => String(x || "").toLowerCase().includes(s)));
  }, [list, search, excludeIds, showInactive, selectedIds]);
  const byId = new Map(list.map((i) => [i._id, i]));

  const toggle = (id, on) => onChange(on ? [...value, { influencerId: id, ...rowDef }] : value.filter((v) => v.influencerId !== id));
  const allVisibleOn = visible.length > 0 && visible.every((i) => selectedIds.includes(i._id));
  const toggleAll = (on) => {
    const ids = visible.map((i) => i._id);
    onChange(on
      ? [...value, ...ids.filter((id) => !selectedIds.includes(id)).map((id) => ({ influencerId: id, ...rowDef }))]
      : value.filter((v) => !ids.includes(v.influencerId)));
  };
  function setCommissionMode(on) {
    setWithCommission(on);
    // Off karne pe sab selected rows se commission hata do; on karne pe bulk value lagao
    onChange(value.map((v) => ({ ...v, ...(on ? def : NO_COMMISSION) })));
  }
  // Bulk value badalte hi sab selected rows pe turant lag jaye
  function setBulk(patch) {
    const next = { ...def, ...patch };
    setDef(next);
    onChange(value.map((v) => ({ ...v, ...next })));
  }
  const update = (id, patch) => onChange(value.map((v) => (v.influencerId === id ? { ...v, ...patch } : v)));

  return (
    <div className="dp-page" style={{ gap: 14 }}>
      <div className="dp-card">
        <div className="dp-toolbar">
          <input type="search" placeholder="Search name, email, handle or platform" value={search} onChange={(e) => setSearch(e.target.value)} />
          <label className="dp-check"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />Show inactive</label>
        </div>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead>
              <tr>
                <th style={{ width: 36 }}><input type="checkbox" aria-label="Select all visible" checked={allVisibleOn} onChange={(e) => toggleAll(e.target.checked)} /></th>
                <th>Influencer</th><th>Platform</th><th>Email</th><th>Status</th><th className="num">Codes</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={6} className="dp-empty">Loading influencers…</td></tr>}
              {!loading && visible.length === 0 && <tr><td colSpan={6} className="dp-empty">No influencers found. Add one or import a file.</td></tr>}
              {visible.map((i) => (
                <tr key={i._id} onClick={() => toggle(i._id, !selectedIds.includes(i._id))} style={{ cursor: "pointer" }}>
                  <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${i.name}`} checked={selectedIds.includes(i._id)} onChange={(e) => toggle(i._id, e.target.checked)} /></td>
                  <td><strong>{i.name}</strong></td>
                  <td>{i.platform || "—"}{i.handle ? <span className="muted"> · @{i.handle}</span> : null}</td>
                  <td className="muted">{i.email}</td>
                  <td><span className={`dp-badge ${i.status === "Active" ? "green" : "amber"}`}>{i.status}</span></td>
                  <td className="num">{i.couponCount ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="dp-muted" style={{ margin: "10px 0 0" }}>{value.length} selected · each selected influencer gets exactly one unique code in this campaign.</p>
      </div>

      <div className="dp-card">
        <div className="dp-card-header">
          <h3>Commission</h3>
          <div className="dp-actions" role="radiogroup" aria-label="Set commission">
            <label className="dp-check"><input type="radio" name="withCommission" checked={!withCommission} onChange={() => setCommissionMode(false)} />No commission</label>
            <label className="dp-check"><input type="radio" name="withCommission" checked={withCommission} onChange={() => setCommissionMode(true)} />Set commission</label>
          </div>
        </div>
        {!withCommission ? (
          <p className="dp-muted" style={{ margin: 0 }}>No commission will be set for the selected influencers.</p>
        ) : (
          <>
            <div className="dp-toolbar" style={{ marginBottom: 12 }}>
              <span className="muted">Bulk set:</span>
              <select className="dp-input" style={{ width: "auto" }} value={def.commissionType} onChange={(e) => setBulk({ commissionType: e.target.value })}>
                {COMMISSION_SET.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <input className="dp-input" style={{ width: 110 }} type="number" min="0" value={def.commissionValue} onChange={(e) => setBulk({ commissionValue: Number(e.target.value) })} />
              <span className="muted">{def.commissionType === "percentage" ? "%" : `${currency} / order`} · applies to all selected; change a row below to override it</span>
            </div>
            {value.length === 0 ? <p className="dp-muted">Select influencers above.</p> : (
              <div className="dp-table-wrap">
                <table className="dp-table">
                  <thead><tr><th>Influencer</th><th>Commission type</th><th>Value</th><th>Commission set</th></tr></thead>
                  <tbody>
                    {value.map((v) => (
                      <tr key={v.influencerId}>
                        <td>{byId.get(v.influencerId)?.name || v.influencerId}</td>
                        <td>
                          <select className="dp-input" value={v.commissionType} onChange={(e) => update(v.influencerId, { commissionType: e.target.value })}>
                            {COMMISSION.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                          </select>
                        </td>
                        <td>
                          <input className="dp-input" style={{ maxWidth: 140 }} type="number" min="0" disabled={v.commissionType === "none"} value={v.commissionValue}
                            onChange={(e) => update(v.influencerId, { commissionValue: Number(e.target.value) })} />
                          <span className="muted"> {v.commissionType === "percentage" ? "%" : v.commissionType === "fixed_per_order" ? `${currency} / order` : ""}</span>
                        </td>
                        <td><strong>{describeCommission(v, currency)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
