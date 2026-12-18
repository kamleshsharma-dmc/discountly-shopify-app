import { useEffect, useState } from "react";
import { platformApi, useApi } from "../../../services/platformApi";
import { Banner, fmtDate } from "../ui";
import { clearStaffCache, useStaff } from "../useStaff";

const ROLES = [
  { value: "owner", label: "Owner" },
  { value: "admin", label: "Admin — bulk actions, delete, pause/complete, settings" },
  { value: "manager", label: "Manager — campaigns, influencers, single codes" },
  { value: "viewer", label: "Viewer — read only" },
];

export default function SettingsPage() {
  const staff = useStaff();
  const { data, loading, error, reload } = useApi("platform/settings");
  const [defaults, setDefaults] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    if (data) setDefaults({ defaultPrefix: "", defaultCodeStyle: "legacy", defaultCommissionType: "none", defaultCommissionValue: 0, ...(data.shop?.settings || {}) });
  }, [data]);
  if (loading || !defaults) return <section className="dp-page"><div className="dp-card dp-empty">{error || "Loading…"}</div></section>;
  const isAdmin = ["admin", "owner"].includes(staff?.role);
  const missing = data.requiredScopes.filter((s) => !data.grantedScopes.includes(s));

  async function saveUser(u, patch) {
    try { await platformApi.updateUser(u.id, { ...patch }); clearStaffCache(); setMsg({ tone: "success", text: "User updated." }); reload(); }
    catch (e) { setMsg({ tone: "critical", text: e.message }); }
  }
  async function saveDefaults() {
    try { await platformApi.saveSettings(defaults); setMsg({ tone: "success", text: "Defaults saved." }); reload(); }
    catch (e) { setMsg({ tone: "critical", text: e.message }); }
  }

  return (
    <section className="dp-page">
      <div className="dp-page-header"><div><h2>Settings</h2><p>Shopify connection, users & permissions, and defaults.</p></div></div>
      {msg && <Banner tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Banner>}

      <div className="dp-card">
        <h3>Shopify connection</h3>
        <dl className="dp-review" style={{ marginTop: 12 }}>
          <dt>Store</dt><dd>{data.shop?.shop_name || data.shop?.shop} <span className="dp-badge green">Connected</span></dd>
          <dt>Domain</dt><dd>{data.shop?.shop}</dd>
          <dt>Currency</dt><dd>{data.shop?.currency || "—"}</dd>
          <dt>Installed</dt><dd>{fmtDate(data.shop?.installed_at, true)}</dd>
          <dt>Permissions</dt><dd>{data.grantedScopes.join(", ") || "—"}</dd>
        </dl>
        {missing.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Banner tone="warning" title="Some permissions are missing">
              Missing: {missing.join(", ")}. Add them to shopify.app.toml, run <code>shopify app deploy</code>, then open the app again to approve.
            </Banner>
          </div>
        )}
      </div>

      <div className="dp-card">
        <h3>Users & permissions</h3>
        <p className="dp-sub">Staff appear here after they open the app once. The first person to open it becomes the owner. Add a display name so audit logs show who did what.</p>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead><tr><th>Display name</th><th>Shopify staff ID</th><th>Last seen</th><th>Role</th></tr></thead>
            <tbody>
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td>
                    {isAdmin ? (
                      <input className="dp-input" defaultValue={u.name} placeholder="Name" onBlur={(e) => e.target.value !== u.name && saveUser(u, { name: e.target.value })} />
                    ) : (u.name || "—")}
                    {u.shopify_user_id === staff?.shopifyUserId && <span className="muted"> (you)</span>}
                  </td>
                  <td className="muted">{u.shopify_user_id}</td>
                  <td className="muted">{fmtDate(u.last_seen_at, true)}</td>
                  <td>
                    {isAdmin ? (
                      <select className="dp-input" value={u.role} onChange={(e) => saveUser(u, { role: e.target.value })}>
                        {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    ) : u.role}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dp-card dp-form">
        <h3>Defaults for new campaigns</h3>
        <div className="dp-form-row">
          <div className="dp-field"><label>Default code prefix</label><input disabled={!isAdmin} value={defaults.defaultPrefix} onChange={(e) => setDefaults({ ...defaults, defaultPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></div>
          <div className="dp-field"><label>Default code style</label>
            <select disabled={!isAdmin} value={defaults.defaultCodeStyle} onChange={(e) => setDefaults({ ...defaults, defaultCodeStyle: e.target.value })}>
              <option value="legacy">Prefix + name + value</option><option value="random">Prefix + random</option><option value="handle">Prefix + social handle</option>
            </select>
          </div>
        </div>
        <div className="dp-form-row">
          <div className="dp-field"><label>Default commission</label>
            <select disabled={!isAdmin} value={defaults.defaultCommissionType} onChange={(e) => setDefaults({ ...defaults, defaultCommissionType: e.target.value })}>
              <option value="none">No commission</option><option value="percentage">% of revenue</option><option value="fixed_per_order">Fixed per order</option>
            </select>
          </div>
          <div className="dp-field"><label>Default commission value</label><input type="number" min="0" disabled={!isAdmin} value={defaults.defaultCommissionValue} onChange={(e) => setDefaults({ ...defaults, defaultCommissionValue: Number(e.target.value) })} /></div>
        </div>
        {isAdmin && <div><button type="button" className="dp-btn primary" onClick={saveDefaults}>Save defaults</button></div>}
      </div>
    </section>
  );
}
