import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { platformApi, useApi } from "../../../services/platformApi";
import { Banner } from "../ui";
import DiscountConfigForm, { configErrors, withDefaults } from "../DiscountConfigForm";
import { CampaignDetailsFields } from "./CampaignWizard";
import { useStaff } from "../useStaff";

export default function CampaignEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const staff = useStaff();
  const { data, loading, error } = useApi(`campaigns/${id}`);
  const [details, setDetails] = useState(null);
  const [kind, setKind] = useState("basic");
  const [config, setConfig] = useState(null);
  const [prefix, setPrefix] = useState("");
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    const c = data.campaign;
    setDetails({ name: c.name, description: c.description || "", campaignType: c.campaignType, startsAt: c.startsAt, endsAt: c.endsAt });
    setKind(c.discountKind);
    setConfig(withDefaults(c.discountConfig));
    setPrefix(c.codeSettings?.prefix || "");
  }, [data]);

  if (loading || (!details && !error)) return <section className="dp-page"><div className="dp-card dp-empty">Loading…</div></section>;
  if (error) return <section className="dp-page"><Banner tone="critical">{error}</Banner></section>;
  const c = data.campaign;
  const live = data.codes.filter((x) => x.inShopify).length;
  const started = ["active", "paused", "completed"].includes(c.status) && new Date(c.startsAt) <= new Date();

  async function save() {
    const e = [...configErrors(kind, config)];
    if (!details.name.trim()) e.push("Enter a campaign name.");
    if (details.endsAt && new Date(details.endsAt) <= new Date(details.startsAt)) e.push("End date must be after the start date.");
    setErrors(e);
    if (e.length) return;
    setSaving(true);
    try {
      await platformApi.updateCampaign(c.id, { ...details, discountKind: kind, discountConfig: config, codeSettings: { ...c.codeSettings, prefix } });
      navigate(`/campaigns/${c.id}`);
    } catch (err) {
      setErrors([err.message]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dp-page">
      <div className="dp-page-header">
        <div><button type="button" className="dp-link" onClick={() => navigate(`/campaigns/${c.id}`)}>← {c.name}</button><h2 style={{ marginTop: 6 }}>Edit campaign</h2></div>
        <div className="dp-actions">
          <button type="button" className="dp-btn" onClick={() => navigate(`/campaigns/${c.id}`)}>Cancel</button>
          <button type="button" className="dp-btn primary" disabled={saving || staff?.role === "viewer"} onClick={save}>{saving ? "Saving…" : "Save changes"}</button>
        </div>
      </div>
      {errors.length > 0 && <Banner tone="critical" title="Please fix the following" onClose={() => setErrors([])}><ul className="dp-alert-list">{errors.map((x) => <li key={x}>{x}</li>)}</ul></Banner>}
      {c.status === "completed" && <Banner tone="info">Moving the end date into the future re-opens this campaign as paused, so you can resume it.</Banner>}
      <CampaignDetailsFields value={details} onChange={setDetails} lockStart={started} />
      <DiscountConfigForm kind={kind} onKindChange={setKind} value={config} onChange={setConfig} currency={staff?.currency || "INR"} lockedKind={Boolean(c.shopifyDiscountId)} liveCodes={live} />
      <div className="dp-card dp-form">
        <h3>Code prefix for newly added influencers</h3>
        <div className="dp-field" style={{ maxWidth: 320 }}><input value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} /><small>Existing codes keep their text.</small></div>
      </div>
    </section>
  );
}
