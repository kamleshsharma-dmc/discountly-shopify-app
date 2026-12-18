import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { platformApi } from "../../../services/platformApi";
import { Banner, Modal, describeDiscount, fmtDate, fromLocalInput, toLocalInput } from "../ui";
import DiscountConfigForm, { DEFAULT_CONFIG, configErrors, withDefaults } from "../DiscountConfigForm";
import InfluencerSelector from "../InfluencerSelector";
import { useStaff } from "../useStaff";

const STEPS = ["Campaign details", "Discount configuration", "Select influencers", "Generate codes", "Review & launch"];
export const CAMPAIGN_TYPES = [
  { value: "influencer", label: "Influencer collaboration" },
  { value: "festive", label: "Festive" },
  { value: "seasonal", label: "Seasonal sale" },
  { value: "product_launch", label: "Product launch" },
  { value: "other", label: "Other" },
];

const startOfTomorrow = () => { const d = new Date(Date.now() + 864e5); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const plusDays = (iso, n) => new Date(new Date(iso).getTime() + n * 864e5).toISOString();

export function CampaignDetailsFields({ value, onChange, lockStart = false }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const bad = value.startsAt && value.endsAt && new Date(value.endsAt) <= new Date(value.startsAt);
  return (
    <div className="dp-card dp-form">
      <div className="dp-field"><label>Campaign name</label><input value={value.name} onChange={set("name")} placeholder="e.g. Diwali Influencer Drive" maxLength={100} /></div>
      <div className="dp-field"><label>Description</label><textarea value={value.description} onChange={set("description")} placeholder="Internal notes about this campaign" /></div>
      <div className="dp-form-row">
        <div className="dp-field">
          <label>Start date & time</label>
          <input type="datetime-local" disabled={lockStart} value={toLocalInput(value.startsAt)} onChange={(e) => onChange({ ...value, startsAt: fromLocalInput(e.target.value) })} />
          <small>{lockStart ? "The campaign has already started." : "Scheduled codes start working at this time."}</small>
        </div>
        <div className="dp-field">
          <label>End date & time</label>
          <input type="datetime-local" value={toLocalInput(value.endsAt)} onChange={(e) => onChange({ ...value, endsAt: fromLocalInput(e.target.value) })} />
          <small>{bad ? <span className="dp-error-text">End must be after start.</span> : "All codes stop working automatically at this time. Leave empty for no end date."}</small>
        </div>
      </div>
      <p className="dp-muted" style={{ margin: 0 }}>Times use your browser’s time zone.</p>
    </div>
  );
}

export default function CampaignWizard() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const staff = useStaff();
  const currency = staff?.currency || "INR";
  const [step, setStep] = useState(0);
  const [details, setDetails] = useState({ name: "", description: "", campaignType: "influencer", startsAt: startOfTomorrow(), endsAt: plusDays(startOfTomorrow(), 30) });
  const [kind, setKind] = useState("basic");
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [assignments, setAssignments] = useState([]);
  const [codeSettings, setCodeSettings] = useState({ style: "legacy", prefix: "", length: 6, suffix: "" });
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState("");
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [defaults, setDefaults] = useState(null);

  useEffect(() => {
    platformApi.settings().then((d) => {
      const s = d.shop?.settings || {};
      setDefaults({ commissionType: s.defaultCommissionType, commissionValue: s.defaultCommissionValue });
      setCodeSettings((c) => ({ ...c, prefix: c.prefix || s.defaultPrefix || "", style: s.defaultCodeStyle || c.style }));
    }).catch(() => setDefaults({}));
  }, []);

  useEffect(() => {
    const id = params.get("template");
    if (!id) return;
    platformApi.template(id).then(({ template }) => {
      const c = template.config || {};
      setDetails((d) => ({ ...d, campaignType: c.campaignType || d.campaignType, description: c.description || "", endsAt: c.durationDays ? plusDays(d.startsAt, c.durationDays) : d.endsAt }));
      if (c.discountKind) setKind(c.discountKind);
      if (c.discountConfig) setConfig(withDefaults(c.discountConfig));
      if (c.codeSettings) setCodeSettings((s) => ({ ...s, ...c.codeSettings, style: c.codeSettings.style || s.style }));
    }).catch((e) => setErrors([e.message]));
  }, [params]);

  // Selection / format badle to preview dobara banao
  const previewKey = useMemo(() => JSON.stringify([assignments.map((a) => a.influencerId).sort(), codeSettings, kind, config.discountValue]), [assignments, codeSettings, kind, config.discountValue]);
  useEffect(() => { setPreview(null); }, [previewKey]);

  function stepErrors(s) {
    const e = [];
    if (s === 0) {
      if (!details.name.trim()) e.push("Enter a campaign name.");
      if (!details.startsAt) e.push("Choose a start date.");
      if (details.endsAt && new Date(details.endsAt) <= new Date(details.startsAt)) e.push("End date must be after the start date.");
    }
    if (s === 1) e.push(...configErrors(kind, config));
    if (s === 3 && assignments.length) {
      if (!preview) e.push("Generate and review the codes first.");
      else if (preview.some((p) => p.error)) e.push("Fix the highlighted codes.");
    }
    return e;
  }
  const next = () => { const e = stepErrors(step); setErrors(e); if (!e.length) setStep(step + 1); };

  async function generate() {
    setPreviewing(true);
    try {
      const out = await platformApi.previewCodes({ settings: codeSettings, influencerIds: assignments.map((a) => a.influencerId), valueHint: kind === "basic" ? config.discountValue : "" });
      setPreview(out.codes);
    } catch (e) { setErrors([e.message]); }
    setPreviewing(false);
  }
  async function revalidate(list) {
    const out = await platformApi.validateCodes(list.map((p) => ({ influencerId: p.influencerId, influencerName: p.influencerName, code: p.code })));
    setPreview(out.codes);
  }

  async function submit(action) {
    const all = [0, 1, 3].flatMap(stepErrors);
    if (action !== "draft" && !assignments.length) all.push("Select at least one influencer to launch.");
    if (action === "schedule" && new Date(details.startsAt) <= new Date()) all.push("To schedule, the start date must be in the future. Use “Activate now” instead.");
    setErrors(all);
    if (all.length) return;
    setSaving(action);
    try {
      const codes = new Map((preview || []).map((p) => [p.influencerId, p.code]));
      const out = await platformApi.createCampaign({
        ...details, discountKind: kind, discountConfig: config, codeSettings,
        influencers: assignments.map((a) => ({ ...a, code: codes.get(a.influencerId) })), action,
      });
      navigate(`/campaigns/${out.campaign.id}${out.job ? `?job=${out.job.id}` : ""}`);
    } catch (e) {
      setErrors([e.message]);
    } finally {
      setSaving("");
    }
  }

  async function saveTemplate() {
    try {
      await platformApi.createTemplate({
        name: tplName, description: details.description,
        config: { campaignType: details.campaignType, description: details.description, discountKind: kind, discountConfig: config, codeSettings,
          durationDays: details.endsAt ? Math.round((new Date(details.endsAt) - new Date(details.startsAt)) / 864e5) : null },
      });
      setTplOpen(false);
      alert("Template saved.");
    } catch (e) { alert(e.message); }
  }

  const sample = (style) => (style === "random" ? `${codeSettings.prefix || "DIWALI"}-7KQ2MX` : style === "handle" ? `${codeSettings.prefix || "DIWALI"}-PRIYASTYLES${codeSettings.suffix}` : `${codeSettings.prefix || "DIW"}PRI${kind === "basic" ? config.discountValue : ""}`);

  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div><h2>Create campaign</h2><p>Campaign → influencers → one unique code each → launch.</p></div>
        <div className="dp-actions">
          <button type="button" className="dp-btn" onClick={() => navigate("/campaigns/templates")}>Start from template</button>
          <button type="button" className="dp-btn" onClick={() => { setTplName(details.name ? `${details.name} template` : ""); setTplOpen(true); }}>Save as template</button>
        </div>
      </div>

      <div className="dp-steps">
        {STEPS.map((s, i) => (
          <button key={s} type="button" disabled={i > step} className={`dp-step${i === step ? " is-current" : i < step ? " is-done" : ""}`} onClick={() => { setErrors([]); setStep(i); }}>
            <b>{i < step ? "✓" : i + 1}</b>{s}
          </button>
        ))}
      </div>

      {errors.length > 0 && (
        <Banner tone="critical" title="Please fix the following" onClose={() => setErrors([])}>
          <ul className="dp-alert-list">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </Banner>
      )}

      {step === 0 && <CampaignDetailsFields value={details} onChange={setDetails} />}
      {step === 1 && <DiscountConfigForm kind={kind} onKindChange={setKind} value={config} onChange={setConfig} currency={currency} />}
      {step === 2 && defaults && <InfluencerSelector value={assignments} onChange={setAssignments} currency={currency} defaults={defaults} />}

      {step === 3 && (
        <div className="dp-grid-2" style={{ gridTemplateColumns: "1fr 2fr" }}>
          <div className="dp-card dp-form">
            <h3>Code format</h3>
            <div className="dp-field"><label>Prefix</label><input value={codeSettings.prefix} maxLength={20} placeholder="DIWALI"
              onChange={(e) => setCodeSettings({ ...codeSettings, prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></div>
            <div className="dp-field"><label>Style</label>
              <select value={codeSettings.style} onChange={(e) => setCodeSettings({ ...codeSettings, style: e.target.value })}>
                <option value="legacy">Prefix + name + value (e.g. {sample("legacy")})</option>
                <option value="random">Prefix + random (e.g. {sample("random")})</option>
                <option value="handle">Prefix + social handle (e.g. {sample("handle")})</option>
              </select>
            </div>
            {codeSettings.style === "random" && <div className="dp-field"><label>Random part length</label><input type="number" min="4" max="16" value={codeSettings.length} onChange={(e) => setCodeSettings({ ...codeSettings, length: Number(e.target.value) })} /></div>}
            {codeSettings.style === "handle" && <div className="dp-field"><label>Suffix</label><input value={codeSettings.suffix} maxLength={10} placeholder="10" onChange={(e) => setCodeSettings({ ...codeSettings, suffix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></div>}
            <button type="button" className="dp-btn primary" disabled={!assignments.length || previewing} onClick={generate}>
              {previewing ? "Generating…" : preview ? "Regenerate codes" : `Generate ${assignments.length} code(s)`}
            </button>
            {!assignments.length && <p className="dp-muted" style={{ margin: 0 }}>No influencers selected — you can save as a draft and add them later.</p>}
            <p className="dp-muted" style={{ margin: 0 }}>Duplicates are checked against every code in your store. Clashes get a random tail automatically.</p>
          </div>
          <div className="dp-card">
            <div className="dp-card-header">
              <h3>Preview</h3>
              {preview && <span className={`dp-badge ${preview.some((p) => p.error) ? "red" : "green"}`}>{preview.some((p) => p.error) ? `${preview.filter((p) => p.error).length} problem(s)` : "All codes valid & unique"}</span>}
            </div>
            {!preview ? <p className="dp-muted">Generate codes to preview and edit them before publishing.</p> : (
              <div className="dp-table-wrap">
                <table className="dp-table">
                  <thead><tr><th>Influencer</th><th>Code (editable)</th></tr></thead>
                  <tbody>
                    {preview.map((p, idx) => (
                      <tr key={p.influencerId}>
                        <td>{p.influencerName}</td>
                        <td>
                          <input className="dp-input" style={{ maxWidth: 280, fontFamily: "var(--mono)", fontWeight: 700 }} value={p.code}
                            onChange={(e) => setPreview(preview.map((x, i) => (i === idx ? { ...x, code: e.target.value.toUpperCase(), error: null } : x)))}
                            onBlur={() => revalidate(preview)} />
                          {p.error && <div className="dp-error-text">{p.error}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="dp-card">
          <h3>Review</h3>
          <dl className="dp-review" style={{ marginTop: 12 }}>
            <dt>Name</dt><dd>{details.name}</dd>
            <dt>Runs</dt><dd>{fmtDate(details.startsAt, true)} → {details.endsAt ? fmtDate(details.endsAt, true) : "no end date"}</dd>
            <dt>Discount rule</dt><dd>{describeDiscount(kind, config, currency)}</dd>
            <dt>Usage</dt><dd>{config.limitTotalUses ? `${config.usageLimit} total uses` : "Unlimited uses"}{config.appliesOncePerCustomer ? " · once per customer" : ""}</dd>
            <dt>Eligibility</dt><dd>{config.eligibility === "all" ? "All customers" : config.eligibility === "segments" ? `${config.customerSegmentIds.length} segment(s)` : `${config.customerIds.length} customer(s)`}</dd>
            <dt>Influencers</dt><dd>{assignments.length} selected</dd>
            <dt>Codes</dt><dd>{preview ? `${preview.length} unique codes, e.g. ${preview.slice(0, 3).map((p) => p.code).join(", ")}` : "—"}</dd>
          </dl>
          <div style={{ marginTop: 16 }}>
            <Banner tone="info">
              <b>Save as draft</b> keeps everything in Discountly only. <b>Schedule</b> creates the campaign in Shopify now; codes start working at the start date.
              <b> Activate now</b> makes the codes usable immediately. All codes stop automatically at the end date — no manual step needed.
            </Banner>
          </div>
          <div className="dp-actions" style={{ justifyContent: "flex-end", marginTop: 16 }}>
            <button type="button" className="dp-btn" disabled={!!saving} onClick={() => submit("draft")}>{saving === "draft" ? "Saving…" : "Save as draft"}</button>
            <button type="button" className="dp-btn soft" disabled={!!saving || new Date(details.startsAt) <= new Date()} onClick={() => submit("schedule")}>{saving === "schedule" ? "Scheduling…" : "Schedule"}</button>
            <button type="button" className="dp-btn primary" disabled={!!saving} onClick={() => submit("activate")}>{saving === "activate" ? "Activating…" : "Activate now"}</button>
          </div>
        </div>
      )}

      <div className="dp-wizard-footer">
        <button type="button" className="dp-btn" disabled={step === 0} onClick={() => { setErrors([]); setStep(step - 1); }}>Back</button>
        {step < STEPS.length - 1 && <button type="button" className="dp-btn primary" onClick={next}>Next: {STEPS[step + 1]}</button>}
      </div>

      <Modal open={tplOpen} title="Save as template" onClose={() => setTplOpen(false)}
        footer={<><button type="button" className="dp-btn" onClick={() => setTplOpen(false)}>Cancel</button><button type="button" className="dp-btn primary" disabled={!tplName.trim()} onClick={saveTemplate}>Save</button></>}>
        <div className="dp-field"><label>Template name</label><input value={tplName} onChange={(e) => setTplName(e.target.value)} /></div>
        <p className="dp-muted" style={{ margin: 0 }}>Saves the type, duration, discount rule and code format — not the dates or influencers.</p>
      </Modal>
    </section>
  );
}
