import { useCallback, useEffect, useState } from "react";
import { platformApi } from "../../services/platformApi";
import { Modal } from "./ui";

/**
 * Shopify jaisa picker: search ya Browse se list khulti hai, tick karke Add.
 * selected: [{ id, title }], load(query) => Promise<[{ id, title, subtitle }]>
 */
export function BrowsePicker({ noun, selected = [], onChange, load, help }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState([]);
  const [result, setResult] = useState({ options: [], loading: true, error: "" });

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const t = setTimeout(async () => {
      setResult((r) => ({ ...r, loading: true, error: "" }));
      try {
        const options = await load(query);
        if (!cancelled) setResult({ options, loading: false, error: "" });
      } catch (e) {
        if (!cancelled) setResult({ options: [], loading: false, error: e.message });
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [open, query, load]);

  const show = (text) => { setQuery(text); setPicked(selected); setResult({ options: [], loading: true, error: "" }); setOpen(true); };
  const close = () => { setOpen(false); setQuery(""); };
  const add = () => { onChange(picked); close(); };
  const toggle = (o) => setPicked((list) => (list.some((x) => x.id === o.id) ? list.filter((x) => x.id !== o.id) : [...list, { id: o.id, title: o.title }]));
  const changed = picked.length !== selected.length || picked.some((p) => !selected.some((s) => s.id === p.id));

  return (
    <div className="dp-field">
      <div className="dp-browse">
        <input className="dp-input" value="" placeholder={`Search ${noun}s`} aria-label={`Search ${noun}s`} onChange={(e) => show(e.target.value)} />
        <button type="button" className="dp-btn" onClick={() => show("")}>Browse</button>
      </div>
      {selected.length > 0 && (
        <div className="dp-tags">
          {selected.map((s) => (
            <span className="dp-tag" key={s.id}>{s.title || s.id}<button type="button" onClick={() => onChange(selected.filter((x) => x.id !== s.id))} aria-label={`Remove ${s.title || s.id}`}>×</button></span>
          ))}
        </div>
      )}
      {help && <small>{help}</small>}
      <Modal open={open} title={`Add ${noun}s`} onClose={close}
        footer={<>
          <span className="dp-muted" style={{ marginRight: "auto", alignSelf: "center" }}>{picked.length} {noun}{picked.length === 1 ? "" : "s"} selected</span>
          <button type="button" className="dp-btn" onClick={close}>Cancel</button>
          <button type="button" className="dp-btn primary" disabled={!changed} onClick={add}>Add</button>
        </>}>
        <input className="dp-input" autoFocus value={query} maxLength={100} placeholder={`Search ${noun}s`} aria-label={`Search ${noun}s`} onChange={(e) => setQuery(e.target.value)} />
        <div className="dp-browse-list">
          {result.error && <p className="dp-error-text">{result.error}</p>}
          {!result.error && result.loading && <p className="dp-muted">Loading…</p>}
          {!result.error && !result.loading && result.options.length === 0 && <p className="dp-muted">No {noun}s found.</p>}
          {!result.loading && result.options.map((o) => (
            <label key={o.id} className="dp-browse-row">
              <input type="checkbox" checked={picked.some((x) => x.id === o.id)} onChange={() => toggle(o)} />
              <span><b>{o.title}</b>{o.subtitle && <small>{o.subtitle}</small>}</span>
            </label>
          ))}
        </div>
      </Modal>
    </div>
  );
}

const toGid = (id) => (/^\d+$/.test(String(id)) ? `gid://shopify/Customer/${id}` : String(id));
const loadCustomers = (q) => platformApi.formOptions("customers", q).then((d) => d.options || []);

/** Config mein sirf customer IDs save hoti hain; naam dikhane ke liye Shopify se aate hain */
export function CustomerPicker({ ids = [], onChange }) {
  const [names, setNames] = useState({});
  const gids = [...new Set(ids.map(toGid))];
  const missing = gids.filter((id) => !(id in names)).slice(0, 100).join(",");

  useEffect(() => {
    if (!missing) return undefined;
    let cancelled = false;
    platformApi.customersByIds(missing).then((d) => d.options || []).catch(() => []).then((found) => {
      if (cancelled) return;
      const titles = Object.fromEntries(found.map((o) => [o.id, o.title]));
      setNames((n) => ({ ...n, ...Object.fromEntries(missing.split(",").map((id) => [id, titles[id] || `Customer ${id.split("/").pop()}`])) }));
    });
    return () => { cancelled = true; };
  }, [missing]);

  const change = useCallback((list) => {
    setNames((n) => ({ ...n, ...Object.fromEntries(list.map((x) => [x.id, x.title])) }));
    onChange(list.map((x) => x.id));
  }, [onChange]);

  return <BrowsePicker noun="customer" load={loadCustomers} selected={gids.map((id) => ({ id, title: names[id] || "Loading…" }))} onChange={change} />;
}
