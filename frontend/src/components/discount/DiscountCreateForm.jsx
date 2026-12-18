import { useState } from "react";
import { ArrowLeft, Tag } from "lucide-react";

const discountConfig = {
  DiscountCodeBasic: {
    title: "Amount off products",
    description: "Create a discount code for selected products.",
    method: "Discount code",
    fields: ["discountValue", "appliesTo", "minimumPurchase"],
    bulkCodes: true,
  },

  DiscountAutomaticBasic: {
    title: "Amount off products",
    description: "Create an automatic discount on products.",
    method: "Automatic",
    fields: ["discountValue", "appliesTo", "minimumPurchase"],
    bulkCodes: false,
  },

  DiscountCodeBxgy: {
    title: "Buy X get Y",
    description: "Create a Buy X Get Y discount code.",
    method: "Discount code",
    fields: ["buyQuantity", "getQuantity", "discountValue"],
    bulkCodes: true,
  },

  DiscountAutomaticBxgy: {
    title: "Buy X get Y",
    description: "Create an automatic Buy X Get Y discount.",
    method: "Automatic",
    fields: ["buyQuantity", "getQuantity", "discountValue"],
    bulkCodes: false,
  },

  DiscountCodeFreeShipping: {
    title: "Free shipping",
    description: "Create a free shipping discount code.",
    method: "Discount code",
    fields: ["countries", "minimumPurchase"],
    bulkCodes: true,
  },

  DiscountAutomaticFreeShipping: {
    title: "Free shipping",
    description: "Create an automatic free shipping discount.",
    method: "Automatic",
    fields: ["countries", "minimumPurchase"],
    bulkCodes: false,
  },

  DiscountCodeApp: {
    title: "App discount",
    description: "Discount configuration is managed by the Shopify app.",
    method: "Discount code",
    fields: [],
    bulkCodes: false,
  },

  DiscountAutomaticApp: {
    title: "Automatic app discount",
    description: "Discount configuration is managed by the Shopify app.",
    method: "Automatic",
    fields: [],
    bulkCodes: false,
  },
};

export default function DiscountCreateForm({
  discountType,
  onBack,
}) {
  const config = discountConfig[discountType];

  const [form, setForm] = useState({
    title: "",
    discountValue: 10,
    discountMethod: "percentage",
    appliesTo: "all",
    minimumPurchase: "",
    buyQuantity: 1,
    getQuantity: 1,
    countries: "All countries",
    prefix: "DMC",
    quantity: 10,
  });

  const updateField = (name, value) => {
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  if (!config) {
    return (
      <div className="create-discount-page">
        <button onClick={onBack} className="create-back-btn">
          <ArrowLeft size={17} /> Back
        </button>
        <p>Invalid discount type. Please select a type again.</p>
      </div>
    );
  }

  return (
    <div className="create-discount-page">
      <div className="create-discount-top">
        <button onClick={onBack} className="create-back-btn">
          <ArrowLeft size={17} />
          Back
        </button>

        <span className="create-discount-method">
          {config.method}
        </span>
      </div>

      <div className="create-discount-heading">
        <div className="create-discount-icon">
          <Tag size={22} />
        </div>

        <div>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>
      </div>

      <section className="create-discount-card">
        <div className="create-discount-section">
          <h2>General</h2>
          <label>
            Discount title
            <input
              value={form.title}
              onChange={(e) => updateField("title", e.target.value)}
              placeholder="Enter discount title"
            />
          </label>
        </div>

        {config.fields.includes("discountValue") && (
          <div className="create-discount-section">
            <h2>Discount value</h2>
            <div className="create-form-row">
              <label>
                Discount type
                <select
                  value={form.discountMethod}
                  onChange={(e) => updateField("discountMethod", e.target.value)}
                >
                  <option value="percentage">Percentage</option>
                  <option value="fixed">Fixed amount</option>
                </select>
              </label>
              <label>
                Value
                <input
                  type="number"
                  min="0"
                  value={form.discountValue}
                  onChange={(e) => updateField("discountValue", e.target.value)}
                />
              </label>
            </div>
          </div>
        )}

        {config.fields.includes("appliesTo") && (
          <div className="create-discount-section">
            <h2>Applies to</h2>
            <label>
              Products
              <select
                value={form.appliesTo}
                onChange={(e) => updateField("appliesTo", e.target.value)}
              >
                <option value="all">All products</option>
                <option value="specific">Specific products</option>
                <option value="collections">Specific collections</option>
              </select>
            </label>
          </div>
        )}

        {config.fields.includes("buyQuantity") && (
          <>
            <div className="create-discount-section">
              <h2>Customer buys</h2>
              <label>
                Minimum quantity
                <input
                  type="number"
                  min="1"
                  value={form.buyQuantity}
                  onChange={(e) => updateField("buyQuantity", e.target.value)}
                />
              </label>
            </div>
            <div className="create-discount-section">
              <h2>Customer gets</h2>
              <label>
                Quantity
                <input
                  type="number"
                  min="1"
                  value={form.getQuantity}
                  onChange={(e) => updateField("getQuantity", e.target.value)}
                />
              </label>
            </div>
          </>
        )}

        {config.fields.includes("countries") && (
          <div className="create-discount-section">
            <h2>Shipping countries</h2>
            <label>
              Countries
              <select
                value={form.countries}
                onChange={(e) => updateField("countries", e.target.value)}
              >
                <option>All countries</option>
                <option>Specific countries</option>
              </select>
            </label>
          </div>
        )}

        <div className="create-discount-section">
          <h2>Customer eligibility</h2>
          <label>
            Eligibility
            <select>
              <option>All customers</option>
              <option>Specific customer segments</option>
              <option>Specific customers</option>
            </select>
          </label>
        </div>

        <div className="create-discount-section">
          <h2>Minimum purchase requirements</h2>
          <label>
            Minimum purchase amount
            <input
              type="number"
              min="0"
              value={form.minimumPurchase}
              onChange={(e) => updateField("minimumPurchase", e.target.value)}
              placeholder="0.00"
            />
          </label>
        </div>

        {config.bulkCodes && (
          <div className="create-discount-section">
            <h2>Bulk coupon generation</h2>
            <div className="create-form-row">
              <label>
                Coupon prefix
                <input
                  value={form.prefix}
                  onChange={(e) => updateField("prefix", e.target.value.toUpperCase())}
                />
              </label>
              <label>
                Number of codes
                <input
                  type="number"
                  min="1"
                  max="250"
                  value={form.quantity}
                  onChange={(e) => updateField("quantity", e.target.value)}
                />
              </label>
            </div>
          </div>
        )}

        <div className="create-discount-section">
          <h2>Active dates</h2>
          <div className="create-form-row">
            <label>
              Start date
              <input type="datetime-local" />
            </label>
            <label>
              End date
              <input type="datetime-local" />
            </label>
          </div>
        </div>
      </section>

      <div className="create-discount-footer">
        <button onClick={onBack} className="create-cancel-btn">
          Cancel
        </button>

        <button
          className="create-save-btn"
          onClick={() => {
            console.log("Selected type:", discountType);
            console.log("Form data:", form);
          }}
        >
          Save discount
        </button>
      </div>
    </div>
  );
}