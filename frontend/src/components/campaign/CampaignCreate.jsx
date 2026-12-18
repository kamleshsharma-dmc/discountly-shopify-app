
import { useEffect, useMemo, useState } from "react";

import { fetchInfluencersApi } from "../../services/influencerApi";
import { fetchCollectionsApi } from "../../services/collectionApi";

import "./CampaignCreate.css";

/* ---------- STATIC PRODUCTS ---------- */

const PRODUCTS = [
  "Classic White Tee",
  "Slim Fit Jeans",
  "Running Shoes",
  "Leather Wallet",
  "Cotton Hoodie",
  "Canvas Backpack",
  "Sports Cap",
  "Wrist Watch",
  "Denim Jacket",
  "Sunglasses",
].map((title, i) => ({
  id: `prod-${i + 1}`,
  title,
}));

/* ---------- DISCOUNT TYPES ---------- */

const DISCOUNT_TYPES = [
  {
    value: "percentage",
    label: "Percentage",
    hint: "e.g. 10% off",
  },
  {
    value: "fixed",
    label: "Fixed amount",
    hint: "e.g. ₹200 off",
  },
];

/* ---------- APPLIES TO ---------- */

const APPLIES_TO = [
  { value: "all", label: "All products" },
  { value: "collections", label: "Specific collections" },
  { value: "products", label: "Specific products" },
];

/* ---------- SEARCHABLE MULTI PICKER ---------- */

/* ---------- SEARCHABLE MULTI PICKER ---------- */

function SearchPicker({
  label,
  placeholder,
  items,
  selected,
  onChange,
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();

    return items.filter(
      (item) =>
        !selected.some((selectedItem) => selectedItem.id === item.id) &&
        (!q || item.title.toLowerCase().includes(q))
    );
  }, [items, selected, query]);

  const add = (item) => {
    onChange([...selected, item]);
    setQuery("");
    setOpen(false);
  };

  const remove = (id) => {
    onChange(selected.filter((item) => item.id !== id));
  };

  return (
    <div className="campaign-picker">
      <label>{label}</label>

      <div className="campaign-picker-box">
        <input
          type="text"
          value={query}
          placeholder={placeholder}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />

        {open && (
          <ul className="campaign-suggestions">
            {suggestions.length === 0 ? (
              <li className="campaign-suggestion-empty">
                No results found
              </li>
            ) : (
              suggestions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="campaign-suggestion-item"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => add(item)}
                  >
                    <span className="campaign-item-image">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.title}
                          loading="lazy"
                        />
                      ) : (
                        <span className="campaign-image-placeholder">
                          <icon name="image" />
                        </span>
                      )}
                    </span>

                    <span className="campaign-item-details">
                      <strong>{item.title}</strong>

                      {item.productsCount !== undefined && (
                        <small>
                          {item.productsCount} products
                        </small>
                      )}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      {selected.length > 0 && (
        <div className="campaign-chips">
          {selected.map((item) => (
            <span className="campaign-chip" key={item.id}>
              {item.image && (
                <img
                  src={item.image}
                  alt={item.title}
                  className="campaign-chip-image"
                />
              )}

              {item.title}

              <button
                type="button"
                aria-label={`Remove ${item.title}`}
                onClick={() => remove(item.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- MAIN COMPONENT ---------- */

export default function CampaignCreate({ onCancel }) {
  const [title, setTitle] = useState("");

  /* ---------- INFLUENCER STATES ---------- */

  const [influencers, setInfluencers] = useState([]);
  const [influencerLoading, setInfluencerLoading] = useState(true);
  const [influencerError, setInfluencerError] = useState("");

  const [influencerSearch, setInfluencerSearch] = useState("");
  const [selectedInfluencers, setSelectedInfluencers] = useState([]);

  /* ---------- COLLECTION STATES ---------- */

  const [collections, setCollections] = useState([]);
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [collectionError, setCollectionError] = useState("");

  const [selectedCollections, setSelectedCollections] = useState([]);

  /* ---------- DISCOUNT STATES ---------- */

  const [discountType, setDiscountType] = useState("percentage");
  const [discountValue, setDiscountValue] = useState("");

  /* ---------- PRODUCT STATES ---------- */

  const [appliesTo, setAppliesTo] = useState("all");
  const [selectedProducts, setSelectedProducts] = useState([]);

  /* ---------- FORM STATES ---------- */

  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  /* ---------- FETCH ACTIVE INFLUENCERS ---------- */

  useEffect(() => {
    let cancelled = false;

    const loadInfluencers = async () => {
      setInfluencerLoading(true);
      setInfluencerError("");

      try {
        const data = await fetchInfluencersApi();

        if (cancelled) return;

        const activeInfluencers = data.filter(
          (influencer) =>
            String(influencer.status || "")
              .trim()
              .toLowerCase() === "active"
        );

        setInfluencers(activeInfluencers);
      } catch (error) {
        if (!cancelled) {
          setInfluencerError(
            error.message || "Unable to load influencers."
          );
        }
      } finally {
        if (!cancelled) {
          setInfluencerLoading(false);
        }
      }
    };

    loadInfluencers();

    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------- FETCH SHOPIFY COLLECTIONS ---------- */

  useEffect(() => {
    let cancelled = false;

    const loadCollections = async () => {
      setCollectionLoading(true);
      setCollectionError("");

      try {
        const data = await fetchCollectionsApi();

        if (cancelled) return;

        const formattedCollections = data.map((collection) => ({
          id: collection.id,
          title: collection.title,
          handle: collection.handle,
          image: collection.image || null,
          productsCount: collection.productsCount || 0,
        }));

        setCollections(formattedCollections);
      } catch (error) {
        if (!cancelled) {
          setCollectionError(
            error.message || "Unable to load Shopify collections."
          );
        }
      } finally {
        if (!cancelled) {
          setCollectionLoading(false);
        }
      }
    };

    loadCollections();

    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------- FILTER INFLUENCERS ---------- */

  const filteredInfluencers = useMemo(() => {
    const q = influencerSearch.trim().toLowerCase();

    if (!q) return influencers;

    return influencers.filter((influencer) => {
      const name = String(
        influencer.name || influencer.fullName || ""
      ).toLowerCase();

      const email = String(influencer.email || "").toLowerCase();

      return name.includes(q) || email.includes(q);
    });
  }, [influencers, influencerSearch]);

  /* ---------- INFLUENCER HELPERS ---------- */

  const getInfluencerId = (influencer) =>
    String(influencer._id || influencer.id);

  const getInfluencerName = (influencer) =>
    influencer.name || influencer.fullName || "Unnamed Influencer";

  const allFilteredSelected =
    filteredInfluencers.length > 0 &&
    filteredInfluencers.every((influencer) =>
      selectedInfluencers.includes(getInfluencerId(influencer))
    );

  /* ---------- TOGGLE INFLUENCER ---------- */

  const toggleInfluencer = (id) => {
    setSelectedInfluencers((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id]
    );

    setErrors((prev) => ({
      ...prev,
      influencers: "",
    }));
  };

  /* ---------- SELECT ALL INFLUENCERS ---------- */

  const toggleSelectAll = () => {
    const ids = filteredInfluencers.map(getInfluencerId);

    setSelectedInfluencers((prev) =>
      allFilteredSelected
        ? prev.filter((id) => !ids.includes(id))
        : [...new Set([...prev, ...ids])]
    );

    setErrors((prev) => ({
      ...prev,
      influencers: "",
    }));
  };

  /* ---------- VALIDATION ---------- */

  const validate = () => {
    const next = {};

    if (!title.trim()) {
      next.title = "Campaign title is required.";
    }

    if (selectedInfluencers.length === 0) {
      next.influencers = "Select at least one influencer.";
    }

    if (!discountValue || Number(discountValue) <= 0) {
      next.discountValue = "Enter a valid discount value.";
    } else if (
      discountType === "percentage" &&
      Number(discountValue) > 100
    ) {
      next.discountValue = "Percentage cannot exceed 100.";
    }

    if (
      appliesTo === "collections" &&
      selectedCollections.length === 0
    ) {
      next.appliesTo = "Select at least one collection.";
    }

    if (
      appliesTo === "products" &&
      selectedProducts.length === 0
    ) {
      next.appliesTo = "Select at least one product.";
    }

    if (
      appliesTo === "collections" &&
      collectionError
    ) {
      next.appliesTo = "Unable to load collections. Please try again.";
    }

    return next;
  };

  /* ---------- SUBMIT ---------- */

  const handleSubmit = (e) => {
    e.preventDefault();

    const found = validate();

    setErrors(found);
    setSubmitted(false);

    if (Object.keys(found).length > 0) return;

    const payload = {
      title: title.trim(),

      influencerIds: selectedInfluencers,

      discountType,
      discountValue: Number(discountValue),

      appliesTo,

      collectionIds:
        appliesTo === "collections"
          ? selectedCollections.map((item) => item.id)
          : [],

      productIds:
        appliesTo === "products"
          ? selectedProducts.map((item) => item.id)
          : [],
    };

    console.log("Campaign Payload:", payload);

    setSubmitted(true);
  };

  /* ---------- UI ---------- */

  return (
    <form
      className="campaign-page"
      onSubmit={handleSubmit}
      noValidate
    >
      {/* HEADER */}

      <div className="campaign-header">
        <div>
          <h2>Create Campaign</h2>
          <p>
            Pick influencers, set a discount and choose where it applies.
          </p>
        </div>
      </div>

      {submitted && (
        <div className="campaign-success">
          Campaign is valid. Payload logged in the console.
        </div>
      )}

      {/* 1. CAMPAIGN DETAILS */}

      <section className="campaign-card">
        <h3>Campaign details</h3>

        <div className="campaign-field">
          <label htmlFor="campaign-title">Title</label>

          <input
            id="campaign-title"
            type="text"
            value={title}
            placeholder="e.g. Winter Sale 2026"
            onChange={(e) => {
              setTitle(e.target.value);
              setErrors((prev) => ({ ...prev, title: "" }));
            }}
          />

          {errors.title && (
            <span className="campaign-error">
              {errors.title}
            </span>
          )}
        </div>
      </section>

      {/* 2. INFLUENCERS */}

      <section className="campaign-card">
        <div className="campaign-card-head">
          <div>
            <h3>Influencers</h3>
            <p>
              Select one, multiple or all active influencers.
            </p>
          </div>

          <span className="campaign-count">
            {selectedInfluencers.length} / {influencers.length} selected
          </span>
        </div>

        <input
          className="campaign-search"
          type="search"
          value={influencerSearch}
          placeholder="Search influencer by name or email"
          onChange={(e) => setInfluencerSearch(e.target.value)}
        />

        {influencerLoading ? (
          <div className="campaign-empty">
            Loading active influencers...
          </div>
        ) : influencerError ? (
          <div className="campaign-error">
            {influencerError}
          </div>
        ) : (
          <>
            <div className="campaign-select-all">
              <label>
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAll}
                  disabled={filteredInfluencers.length === 0}
                />

                Select all ({filteredInfluencers.length})
              </label>

              {selectedInfluencers.length > 0 && (
                <button
                  type="button"
                  className="campaign-link-btn"
                  onClick={() => setSelectedInfluencers([])}
                >
                  Clear selection
                </button>
              )}
            </div>

            <div className="campaign-influencer-list">
              {filteredInfluencers.length === 0 ? (
                <div className="campaign-empty">
                  No active influencers found.
                </div>
              ) : (
                filteredInfluencers.map((inf) => {
                  const id = getInfluencerId(inf);
                  const checked = selectedInfluencers.includes(id);

                  return (
                    <label
                      key={id}
                      className={`campaign-influencer-row ${
                        checked ? "selected" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleInfluencer(id)}
                      />

                      <div className="campaign-influencer-info">
                        <strong>{getInfluencerName(inf)}</strong>

                        <span>
                          {inf.email || "No email available"}
                        </span>
                      </div>

                      <span className="campaign-status active">
                        Active
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </>
        )}

        {errors.influencers && (
          <span className="campaign-error">
            {errors.influencers}
          </span>
        )}
      </section>

      {/* 3. DISCOUNT */}

      <section className="campaign-card">
        <h3>Discount</h3>

        <div className="campaign-field">
          <label>Discount type</label>

          <div className="campaign-option-grid">
            {DISCOUNT_TYPES.map((type) => (
              <button
                type="button"
                key={type.value}
                className={`campaign-option ${
                  discountType === type.value ? "selected" : ""
                }`}
                onClick={() => {
                  setDiscountType(type.value);
                  setErrors((prev) => ({
                    ...prev,
                    discountValue: "",
                  }));
                }}
              >
                <strong>{type.label}</strong>
                <span>{type.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="campaign-field campaign-field-narrow">
          <label htmlFor="campaign-value">
            Discount value
          </label>

          <div className="campaign-input-suffix">
            <input
              id="campaign-value"
              type="number"
              min="0"
              max={discountType === "percentage" ? 100 : undefined}
              value={discountValue}
              placeholder={
                discountType === "percentage" ? "10" : "200"
              }
              onChange={(e) => {
                setDiscountValue(e.target.value);
                setErrors((prev) => ({
                  ...prev,
                  discountValue: "",
                }));
              }}
            />

            <span>
              {discountType === "percentage" ? "%" : "₹"}
            </span>
          </div>

          {errors.discountValue && (
            <span className="campaign-error">
              {errors.discountValue}
            </span>
          )}
        </div>
      </section>

      {/* 4. APPLIES TO */}

      <section className="campaign-card">
        <h3>Applies to</h3>

        <div className="campaign-option-grid three">
          {APPLIES_TO.map((option) => (
            <button
              type="button"
              key={option.value}
              className={`campaign-option ${
                appliesTo === option.value ? "selected" : ""
              }`}
              onClick={() => {
                setAppliesTo(option.value);

                setErrors((prev) => ({
                  ...prev,
                  appliesTo: "",
                }));
              }}
            >
              <strong>{option.label}</strong>
            </button>
          ))}
        </div>

        {/* DYNAMIC SHOPIFY COLLECTIONS */}

        {appliesTo === "collections" && (
          <div className="campaign-collection-section">
            {collectionLoading ? (
              <div className="campaign-empty">
                Loading Shopify collections...
              </div>
            ) : collectionError ? (
              <div className="campaign-error">
                {collectionError}
              </div>
            ) : collections.length === 0 ? (
              <div className="campaign-empty">
                No published Shopify collections found.
              </div>
            ) : (
              <SearchPicker
                label="Search collections"
                placeholder="Type to search Shopify collections"
                items={collections}
                selected={selectedCollections}
                onChange={setSelectedCollections}
              />
            )}
          </div>
        )}

        {/* PRODUCTS - STATIC FOR NOW */}

        {appliesTo === "products" && (
          <SearchPicker
            label="Search products"
            placeholder="Type to search products"
            items={PRODUCTS}
            selected={selectedProducts}
            onChange={setSelectedProducts}
          />
        )}

        {errors.appliesTo && (
          <span className="campaign-error">
            {errors.appliesTo}
          </span>
        )}
      </section>

      {/* 5. ACTIONS */}

      <div className="campaign-actions">
        <button
          type="button"
          className="campaign-cancel-btn"
          onClick={onCancel}
        >
          Cancel
        </button>

        <button
          type="submit"
          className="campaign-submit-btn"
          disabled={
            influencerLoading ||
            !!influencerError ||
            (appliesTo === "collections" && collectionLoading)
          }
        >
          Create campaign
        </button>
      </div>
    </form>
  );
}
