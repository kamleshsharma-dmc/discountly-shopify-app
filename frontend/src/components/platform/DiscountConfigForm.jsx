import { useCallback } from "react";
import { platformApi } from "../../services/platformApi";
import { Banner, Choice, MultiPicker } from "./ui";

/**
 * Campaign ka discount rule (Step 2). Shape purane campaign form jaisa hai, taaki purane campaigns bhi edit hon.
 * Shopify ke saare code discount types: amount off (percentage/fixed), Buy X Get Y, free shipping.
 */
export const DEFAULT_CONFIG = {
  discountMethod: "percentage",
  discountValue: 10,
  fixedAmountPerItem: false,
  appliesTo: "all",
  collectionIds: [], selectedCollections: [],
  productIds: [], selectedProducts: [],
  purchaseType: "one_time",
  eligibility: "all",
  customerSegmentIds: [], selectedSegments: [],
  customerIds: [], customerIdInput: "",
  minimumRequirement: "none",
  minimumRequirementValue: "",
  limitTotalUses: false,
  usageLimit: "",
  appliesOncePerCustomer: true,
  combinesWith: { productDiscounts: false, orderDiscounts: false, shippingDiscounts: false },
  bxgy: {
    buyType: "quantity", buyValue: 1, buyItemsType: "products", buyItemIds: [], selectedBuyItems: [],
    getQuantity: 1, getItemsType: "products", getItemIds: [], selectedGetItems: [], getDiscountPercent: 100, usesPerOrderLimit: "",
  },
  shipping: { destination: "all", countries: [], maxShippingPrice: "" },
};

export function withDefaults(cfg = {}) {
  return {
    ...DEFAULT_CONFIG, ...cfg,
    combinesWith: { ...DEFAULT_CONFIG.combinesWith, ...(cfg.combinesWith || {}) },
    bxgy: { ...DEFAULT_CONFIG.bxgy, ...(cfg.bxgy || {}) },
    shipping: { ...DEFAULT_CONFIG.shipping, ...(cfg.shipping || {}) },
  };
}

/** Client-side check (server bhi validate karta hai) */
export function configErrors(kind, c) {
  const e = [];
  if (kind === "basic") {
    const v = Number(c.discountValue);
    if (!(v > 0)) e.push("Enter a discount value greater than 0.");
    if (c.discountMethod === "percentage" && v > 100) e.push("Percentage cannot be more than 100.");
    if (c.appliesTo === "collections" && !c.collectionIds?.length) e.push("Select at least one collection.");
    if (c.appliesTo === "products" && !c.productIds?.length) e.push("Select at least one product.");
  }
  if (kind === "bxgy") {
    if (!(Number(c.bxgy?.buyValue) > 0)) e.push("Enter what the customer must buy.");
    if (!c.bxgy?.buyItemIds?.length) e.push("Select what the customer buys.");
    if (!c.bxgy?.getItemIds?.length) e.push("Select what the customer gets.");
    if (!(Number(c.bxgy?.getQuantity) > 0)) e.push("Enter how many items the customer gets.");
  }
  if (kind === "free_shipping" && c.shipping?.destination === "countries" && !c.shipping?.countries?.length) e.push("Enter at least one country code.");
  if (kind !== "bxgy" && c.minimumRequirement !== "none" && !(Number(c.minimumRequirementValue) > 0)) e.push("Enter the minimum requirement value.");
  if (c.limitTotalUses && !(Number.isInteger(Number(c.usageLimit)) && Number(c.usageLimit) > 0)) e.push("Usage limit must be a positive whole number.");
  if (c.eligibility === "segments" && !c.customerSegmentIds?.length) e.push("Select at least one customer segment.");
  if (c.eligibility === "customers" && !c.customerIds?.length) e.push("Enter at least one customer ID.");
  return e;
}

export default function DiscountConfigForm({ kind, onKindChange, value, onChange, currency = "INR", lockedKind = false, liveCodes = 0 }) {
  const c = withDefaults(value);
  const set = (patch) => onChange({ ...c, ...patch });
  const setIn = (key, patch) => onChange({ ...c, [key]: { ...c[key], ...patch } });

  const loadProducts = useCallback((q) => platformApi.formOptions("products", q).then((d) => d.options || []), []);
  const loadCollections = useCallback(async (q) => {
    const d = await platformApi.collections();
    const s = q.trim().toLowerCase();
    return (d.collections || []).filter((x) => !s || String(x.title).toLowerCase().includes(s)).slice(0, 50);
  }, []);
  const loadSegments = useCallback(async (q) => {
    const d = await platformApi.formOptions("customerSegments");
    const s = q.trim().toLowerCase();
    return (d.options || []).filter((x) => !s || String(x.title).toLowerCase().includes(s));
  }, []);
  const itemsLoader = (type) => (type === "collections" ? loadCollections : loadProducts);

  return (
    <div className="dp-page" style={{ gap: 14 }}>
      {liveCodes > 0 && (
        <Banner tone="info">This campaign has {liveCodes} code(s) in Shopify. Saving updates the shared discount rule, so every code gets the change at once.</Banner>
      )}
      <div className="dp-card">
        <h3>Discount type</h3>
        <p className="dp-sub">One rule for the whole campaign. Every influencer gets their own unique code on this rule.</p>
        <Choice name="kind" value={kind} onChange={(k) => !lockedKind && onKindChange(k)} options={[
          { value: "basic", label: "Amount off (percentage / fixed)" },
          { value: "bxgy", label: "Buy X Get Y" },
          { value: "free_shipping", label: "Free shipping" },
        ]} />
        {lockedKind && <p className="dp-muted" style={{ marginTop: 8 }}>The type can’t change after the campaign is in Shopify. Duplicate the campaign to use a different type.</p>}
      </div>

      {kind === "basic" && (
        <div className="dp-card dp-form">
          <h3>Discount value</h3>
          <div className="dp-form-row">
            <div className="dp-field">
              <label>Discount</label>
              <select value={c.discountMethod} onChange={(e) => set({ discountMethod: e.target.value })}>
                <option value="percentage">Percentage</option>
                <option value="fixed">Fixed amount ({currency})</option>
              </select>
            </div>
            <div className="dp-field">
              <label>Value {c.discountMethod === "percentage" ? "(%)" : `(${currency})`}</label>
              <input type="number" min="0" value={c.discountValue} onChange={(e) => set({ discountValue: e.target.value === "" ? "" : Number(e.target.value) })} />
            </div>
          </div>
          {c.discountMethod === "fixed" && (
            <label className="dp-check"><input type="checkbox" checked={c.fixedAmountPerItem} onChange={(e) => set({ fixedAmountPerItem: e.target.checked })} />Apply the amount to each eligible item (instead of once per order)</label>
          )}
          <div className="dp-form-row">
            <div className="dp-field">
              <label>Applies to</label>
              <select value={c.appliesTo} onChange={(e) => set({ appliesTo: e.target.value })}>
                <option value="all">All products</option>
                <option value="collections">Specific collections</option>
                <option value="products">Specific products</option>
              </select>
            </div>
            <div className="dp-field">
              <label>Purchase type</label>
              <select value={c.purchaseType} onChange={(e) => set({ purchaseType: e.target.value })}>
                <option value="one_time">One-time purchase</option>
                <option value="subscription">Subscription</option>
                <option value="both">Both</option>
              </select>
            </div>
          </div>
          {c.appliesTo === "collections" && (
            <MultiPicker label="Collections" placeholder="Search collections" load={loadCollections} selected={c.selectedCollections}
              onChange={(list) => set({ selectedCollections: list, collectionIds: list.map((x) => x.id) })} />
          )}
          {c.appliesTo === "products" && (
            <MultiPicker label="Products" placeholder="Search products" load={loadProducts} selected={c.selectedProducts}
              onChange={(list) => set({ selectedProducts: list, productIds: list.map((x) => x.id) })} />
          )}
          <p className="dp-muted" style={{ margin: 0 }}>
            Note: Shopify code discounts have no “maximum discount amount” cap. To limit cost, use a fixed amount, a minimum requirement or usage limits.
          </p>
        </div>
      )}

      {kind === "bxgy" && (
        <div className="dp-card dp-form">
          <h3>Customer buys</h3>
          <div className="dp-form-row">
            <div className="dp-field">
              <label>Requirement</label>
              <select value={c.bxgy.buyType} onChange={(e) => setIn("bxgy", { buyType: e.target.value })}>
                <option value="quantity">Minimum quantity of items</option>
                <option value="amount">Minimum purchase amount</option>
              </select>
            </div>
            <div className="dp-field">
              <label>{c.bxgy.buyType === "amount" ? `Amount (${currency})` : "Quantity"}</label>
              <input type="number" min="1" value={c.bxgy.buyValue} onChange={(e) => setIn("bxgy", { buyValue: Number(e.target.value) })} />
            </div>
          </div>
          <Choice name="buyItemsType" value={c.bxgy.buyItemsType} onChange={(v) => setIn("bxgy", { buyItemsType: v, buyItemIds: [], selectedBuyItems: [] })}
            options={[{ value: "products", label: "Specific products" }, { value: "collections", label: "Specific collections" }]} />
          <MultiPicker placeholder={`Search ${c.bxgy.buyItemsType}`} load={itemsLoader(c.bxgy.buyItemsType)} selected={c.bxgy.selectedBuyItems}
            onChange={(list) => setIn("bxgy", { selectedBuyItems: list, buyItemIds: list.map((x) => x.id) })} />
          <div className="dp-divider" />
          <h3>Customer gets</h3>
          <div className="dp-form-row three">
            <div className="dp-field"><label>Quantity</label><input type="number" min="1" value={c.bxgy.getQuantity} onChange={(e) => setIn("bxgy", { getQuantity: Number(e.target.value) })} /></div>
            <div className="dp-field"><label>Discount on these items (%)</label><input type="number" min="1" max="100" value={c.bxgy.getDiscountPercent} onChange={(e) => setIn("bxgy", { getDiscountPercent: Number(e.target.value) })} /><small>100% = free</small></div>
            <div className="dp-field"><label>Max uses per order</label><input type="number" min="1" value={c.bxgy.usesPerOrderLimit} onChange={(e) => setIn("bxgy", { usesPerOrderLimit: e.target.value })} /><small>Optional</small></div>
          </div>
          <Choice name="getItemsType" value={c.bxgy.getItemsType} onChange={(v) => setIn("bxgy", { getItemsType: v, getItemIds: [], selectedGetItems: [] })}
            options={[{ value: "products", label: "Specific products" }, { value: "collections", label: "Specific collections" }]} />
          <MultiPicker placeholder={`Search ${c.bxgy.getItemsType}`} load={itemsLoader(c.bxgy.getItemsType)} selected={c.bxgy.selectedGetItems}
            onChange={(list) => setIn("bxgy", { selectedGetItems: list, getItemIds: list.map((x) => x.id) })} />
        </div>
      )}

      {kind === "free_shipping" && (
        <div className="dp-card dp-form">
          <h3>Shipping</h3>
          <Choice name="destination" value={c.shipping.destination} onChange={(v) => setIn("shipping", { destination: v })}
            options={[{ value: "all", label: "All countries" }, { value: "countries", label: "Selected countries" }]} />
          {c.shipping.destination === "countries" && (
            <div className="dp-field">
              <label>Country codes</label>
              <input value={(c.shipping.countries || []).join(", ")} placeholder="IN, AE, US"
                onChange={(e) => setIn("shipping", { countries: e.target.value.toUpperCase().split(",").map((x) => x.trim()).filter(Boolean) })} />
              <small>Two-letter ISO codes, separated by commas.</small>
            </div>
          )}
          <div className="dp-field">
            <label>Exclude shipping rates over ({currency})</label>
            <input type="number" min="0" value={c.shipping.maxShippingPrice} onChange={(e) => setIn("shipping", { maxShippingPrice: e.target.value })} />
            <small>Optional</small>
          </div>
        </div>
      )}

      {kind !== "bxgy" && (
        <div className="dp-card dp-form">
          <h3>Minimum purchase requirement</h3>
          <Choice name="minimum" value={c.minimumRequirement} onChange={(v) => set({ minimumRequirement: v })} options={[
            { value: "none", label: "None" }, { value: "amount", label: "Minimum order value" }, { value: "quantity", label: "Minimum quantity" },
          ]} />
          {c.minimumRequirement !== "none" && (
            <div className="dp-field" style={{ maxWidth: 280 }}>
              <label>{c.minimumRequirement === "amount" ? `Minimum order value (${currency})` : "Minimum quantity"}</label>
              <input type="number" min="1" value={c.minimumRequirementValue} onChange={(e) => set({ minimumRequirementValue: e.target.value })} />
            </div>
          )}
        </div>
      )}

      <div className="dp-grid-even">
        <div className="dp-card dp-form">
          <h3>Usage limits</h3>
          <label className="dp-check"><input type="checkbox" checked={c.limitTotalUses} onChange={(e) => set({ limitTotalUses: e.target.checked })} />Limit total uses of this campaign’s discount</label>
          {c.limitTotalUses && (
            <div className="dp-field"><label>Total uses (all codes together)</label><input type="number" min="1" value={c.usageLimit} onChange={(e) => set({ usageLimit: e.target.value })} /></div>
          )}
          <label className="dp-check"><input type="checkbox" checked={c.appliesOncePerCustomer} onChange={(e) => set({ appliesOncePerCustomer: e.target.checked })} />Limit to one use per customer</label>
          <p className="dp-muted" style={{ margin: 0 }}>Shopify applies usage limits to the campaign’s shared discount, so the total is across all influencer codes.</p>
        </div>
        <div className="dp-card dp-form">
          <h3>Customer eligibility</h3>
          <Choice name="eligibility" value={c.eligibility} onChange={(v) => set({ eligibility: v })} options={[
            { value: "all", label: "All customers" }, { value: "segments", label: "Segments" }, { value: "customers", label: "Specific customers" },
          ]} />
          {c.eligibility === "segments" && (
            <MultiPicker placeholder="Search customer segments" load={loadSegments} selected={c.selectedSegments}
              onChange={(list) => set({ selectedSegments: list, customerSegmentIds: list.map((x) => x.id) })} />
          )}
          {c.eligibility === "customers" && (
            <div className="dp-field">
              <label>Shopify customer IDs</label>
              <input value={c.customerIdInput || (c.customerIds || []).join(", ")} placeholder="7012345678901, 7012345678902"
                onChange={(e) => set({ customerIdInput: e.target.value, customerIds: e.target.value.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean) })} />
              <small>Find the ID in Shopify admin → Customers → open a customer (number in the URL).</small>
            </div>
          )}
        </div>
      </div>

      <div className="dp-card dp-form">
        <h3>Combinations</h3>
        <label className="dp-check"><input type="checkbox" checked={c.combinesWith.productDiscounts} onChange={(e) => setIn("combinesWith", { productDiscounts: e.target.checked })} />Combine with product discounts</label>
        <label className="dp-check"><input type="checkbox" checked={c.combinesWith.orderDiscounts} onChange={(e) => setIn("combinesWith", { orderDiscounts: e.target.checked })} />Combine with order discounts</label>
        <label className="dp-check"><input type="checkbox" checked={c.combinesWith.shippingDiscounts} onChange={(e) => setIn("combinesWith", { shippingDiscounts: e.target.checked })} />Combine with shipping discounts</label>
      </div>
    </div>
  );
}
