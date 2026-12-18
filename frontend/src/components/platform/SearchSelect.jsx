import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import "./platform.css";

/**
 * Search wala dropdown (native <select> jaisa dikhta hai).
 * options: [{ value, label }]; value "" = placeholder option (jaise "All campaigns").
 */
export default function SearchSelect({ value, onChange, options, placeholder = "Select", allLabel, ariaLabel, searchPlaceholder = "Search…" }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const listId = useId();

  const all = useMemo(() => (allLabel ? [{ value: "", label: allLabel }, ...options] : options), [allLabel, options]);
  const filtered = useMemo(() => {
    const s = term.trim().toLowerCase();
    return s ? all.filter((o) => String(o.label).toLowerCase().includes(s)) : all;
  }, [all, term]);
  const selected = all.find((o) => String(o.value) === String(value ?? ""));

  // Bahar click karne pe band
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function openMenu() {
    setTerm("");
    setActive(Math.max(0, all.findIndex((o) => String(o.value) === String(value ?? ""))));
    setOpen(true);
    requestAnimationFrame(() => searchRef.current?.focus());
  }
  function pick(o) {
    onChange(o.value);
    setOpen(false);
  }
  function onKeyDown(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, filtered.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (filtered[active]) pick(filtered[active]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  }

  return (
    <div className="dp-search-select" ref={rootRef}>
      <button type="button" className="dp-search-select-trigger" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}>
        <span>{selected?.label ?? placeholder}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="dp-search-select-menu">
          <div className="dp-search-select-search">
            <Search size={14} aria-hidden="true" />
            <input ref={searchRef} type="text" value={term} placeholder={searchPlaceholder} aria-controls={listId}
              onChange={(e) => { setTerm(e.target.value); setActive(0); }} onKeyDown={onKeyDown} />
          </div>
          <ul className="dp-search-select-list" id={listId} role="listbox">
            {filtered.length === 0 && <li className="dp-search-select-empty">No matches</li>}
            {filtered.map((o, i) => (
              <li key={o.value || "__all"} role="option" aria-selected={String(o.value) === String(value ?? "")}
                className={`${i === active ? "is-active" : ""}${String(o.value) === String(value ?? "") ? " is-selected" : ""}`}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(o); }}>
                {o.label}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
