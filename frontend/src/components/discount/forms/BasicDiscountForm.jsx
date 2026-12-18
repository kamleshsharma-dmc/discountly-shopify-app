
import { useEffect, useMemo, useState } from "react";
import { Tag, Zap, Info } from "lucide-react";
import { fetchInfluencersApi } from "../../../services/influencerApi";
import { fetchCollectionsApi } from "../../../services/collectionApi";
import { fetchDiscountFormOptionsApi } from "../../../services/discountApi";
import CampaignCouponsList from "../CampaignCouponsList";
import "./forms.css";

function localDateTimeValue(date) {
    const localDate = new Date(date);
    localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset());
    return localDate.toISOString().slice(0, 16);
}

function getInfluencerCodePreview(prefix, influencerName, discountValue) {
    const normalizedPrefix = String(prefix || "")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toUpperCase();
    const influencerPart = String(influencerName || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z]/g, "")
        .toUpperCase()
        .slice(0, 3) || "INF";
    const numericDiscount = Number(discountValue);

    if (!normalizedPrefix || !Number.isFinite(numericDiscount) || numericDiscount <= 0) {
        return "";
    }

    const discountPart = String(numericDiscount)
        .replace(".", "P")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toUpperCase();

    return `${normalizedPrefix}${influencerPart}${discountPart}`;
}

function useShopifyOptions(resource, enabled, search = "") {
    const [items, setItems] = useState([]);
    const [pageInfo, setPageInfo] = useState({
        hasNextPage: false,
        endCursor: null,
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!enabled) return undefined;

        let cancelled = false;
        const timer = window.setTimeout(async () => {
            setLoading(true);
            setError("");

            try {
                let result;
                if (resource === "collections") {
                    const collections = await fetchCollectionsApi();
                    result = {
                        options: collections.map((collection) => ({
                            id: collection.id,
                            title: collection.title,
                            subtitle: `${collection.productsCount || 0} products`,
                            image: collection.image || null,
                        })),
                        pageInfo: { hasNextPage: false, endCursor: null },
                    };
                } else {
                    result = await fetchDiscountFormOptionsApi(resource, { search });
                }

                if (!cancelled) {
                    setItems(result.options || []);
                    setPageInfo(
                        result.pageInfo || {
                            hasNextPage: false,
                            endCursor: null,
                        }
                    );
                }
            } catch (loadError) {
                if (!cancelled) {
                    setError(loadError.message || "Unable to load Shopify options.");
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        }, resource === "products" ? 300 : 0);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [resource, enabled, search]);

    async function loadMore() {
        if (!pageInfo.hasNextPage || !pageInfo.endCursor || loading) return;

        setLoading(true);
        setError("");
        try {
            const result = await fetchDiscountFormOptionsApi(resource, {
                search,
                after: pageInfo.endCursor,
            });
            setItems((current) => [...current, ...(result.options || [])]);
            setPageInfo(
                result.pageInfo || {
                    hasNextPage: false,
                    endCursor: null,
                }
            );
        } catch (loadError) {
            setError(loadError.message || "Unable to load more Shopify options.");
        } finally {
            setLoading(false);
        }
    }

    return { items, pageInfo, loading, error, loadMore };
}

function MultiSelectField({
    label,
    placeholder,
    items,
    selectedItems,
    onChange,
    search,
    onSearch,
    loading,
    error,
    pageInfo,
    onLoadMore,
}) {
    const query = search.trim().toLowerCase();
    const visibleItems = items.filter(
        (item) =>
            !query ||
            item.title.toLowerCase().includes(query) ||
            item.subtitle.toLowerCase().includes(query)
    );
    const selectedIds = new Set(selectedItems.map((item) => item.id));
    const allVisibleSelected =
        visibleItems.length > 0 &&
        visibleItems.every((item) => selectedIds.has(item.id));

    function toggleAllVisible() {
        onChange(
            allVisibleSelected
                ? selectedItems.filter(
                      (item) => !visibleItems.some((visible) => visible.id === item.id)
                  )
                : [
                      ...selectedItems,
                      ...visibleItems.filter((item) => !selectedIds.has(item.id)),
                  ]
        );
    }

    function toggleItem(item) {
        onChange(
            selectedIds.has(item.id)
                ? selectedItems.filter((selected) => selected.id !== item.id)
                : [...selectedItems, item]
        );
    }

    return (
        <div className="discount-form-group">
            <label>{label} *</label>
            <input
                type="search"
                value={search}
                onChange={(event) => onSearch(event.target.value)}
                placeholder={placeholder}
            />
            <div className="discount-influencer-toolbar">
                <span>{selectedItems.length} selected</span>
                <button
                    type="button"
                    onClick={toggleAllVisible}
                    disabled={visibleItems.length === 0}
                >
                    {allVisibleSelected ? "Clear visible" : "Select visible"}
                </button>
            </div>
            {error && (
                <div className="discount-form-feedback error" role="alert">
                    {error}
                </div>
            )}
            <div className="discount-influencer-list">
                {loading && items.length === 0 ? (
                    <p className="discount-influencer-empty">Loading Shopify options...</p>
                ) : visibleItems.length === 0 ? (
                    <p className="discount-influencer-empty">
                        {items.length ? "No matching results." : "No Shopify options found."}
                    </p>
                ) : (
                    visibleItems.map((item) => (
                        <label className="discount-influencer-option" key={item.id}>
                            <input
                                type="checkbox"
                                checked={selectedIds.has(item.id)}
                                onChange={() => toggleItem(item)}
                            />
                            {item.image && (
                                <img
                                    className="discount-option-image"
                                    src={item.image}
                                    alt=""
                                    loading="lazy"
                                />
                            )}
                            <span>
                                <strong>{item.title}</strong>
                                {item.subtitle && <small>{item.subtitle}</small>}
                            </span>
                        </label>
                    ))
                )}
            </div>
            {pageInfo.hasNextPage && (
                <button
                    type="button"
                    className="discount-load-more"
                    onClick={onLoadMore}
                    disabled={loading}
                >
                    {loading ? "Loading..." : "Load more"}
                </button>
            )}
            {selectedItems.length > 0 && (
                <div className="discount-selected-chips">
                    {selectedItems.map((item) => (
                        <span className="discount-selected-chip" key={item.id}>
                            {item.title}
                            <button
                                type="button"
                                aria-label={`Remove ${item.title}`}
                                onClick={() => toggleItem(item)}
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

function InfluencerDiscountForm({
    onSubmit,
    onBack,
    loading = false,
    editingCampaign,
    onEditCampaign,
    editingCampaignId = "",
    onCancelEdit,
}) {
    const initialConfig = editingCampaign?.config || {};
    const initialInfluencerIds = (editingCampaign?.coupons || []).map(
        (coupon) => String(coupon.influencerId?._id || coupon.influencerId)
    );
    const [campaignName, setCampaignName] = useState(
        initialConfig.campaignName || ""
    );
    const [codePrefix, setCodePrefix] = useState(initialConfig.codePrefix || "");
    const [influencers, setInfluencers] = useState([]);
    const [selectedIds, setSelectedIds] = useState(initialInfluencerIds);
    const [search, setSearch] = useState("");
    const [discountMethod, setDiscountMethod] = useState(
        initialConfig.discountMethod || "percentage"
    );
    const [discountValue, setDiscountValue] = useState(
        String(initialConfig.discountValue ?? "")
    );
    const [fixedAmountPerItem, setFixedAmountPerItem] = useState(
        Boolean(initialConfig.fixedAmountPerItem)
    );
    const [appliesTo, setAppliesTo] = useState(initialConfig.appliesTo || "all");
    const [purchaseType, setPurchaseType] = useState(
        initialConfig.purchaseType || "one_time"
    );
    const [eligibility, setEligibility] = useState(
        initialConfig.eligibility || "all"
    );
    const [minimumRequirement, setMinimumRequirement] = useState(
        initialConfig.minimumRequirement || "none"
    );
    const [minimumRequirementValue, setMinimumRequirementValue] = useState(
        initialConfig.minimumRequirementValue === null ||
            initialConfig.minimumRequirementValue === undefined
            ? ""
            : String(initialConfig.minimumRequirementValue)
    );
    const [startsAt, setStartsAt] = useState(() =>
        initialConfig.startsAt
            ? localDateTimeValue(initialConfig.startsAt)
            : localDateTimeValue(new Date())
    );
    const [endsAt, setEndsAt] = useState(() =>
        initialConfig.endsAt ? localDateTimeValue(initialConfig.endsAt) : ""
    );
    const [usageLimit, setUsageLimit] = useState(
        initialConfig.usageLimit === null ||
            initialConfig.usageLimit === undefined
            ? ""
            : String(initialConfig.usageLimit)
    );
    const [limitTotalUses, setLimitTotalUses] = useState(
        Boolean(initialConfig.limitTotalUses)
    );
    const [appliesOncePerCustomer, setAppliesOncePerCustomer] = useState(
        Boolean(initialConfig.appliesOncePerCustomer)
    );
    const [combinesWith, setCombinesWith] = useState({
        productDiscounts: Boolean(initialConfig.combinesWith?.productDiscounts),
        orderDiscounts: Boolean(initialConfig.combinesWith?.orderDiscounts),
        shippingDiscounts: Boolean(initialConfig.combinesWith?.shippingDiscounts),
    });
    const [tags, setTags] = useState(initialConfig.tags || []);
    const [tagDraft, setTagDraft] = useState("");
    const [collectionSearch, setCollectionSearch] = useState("");
    const [productSearch, setProductSearch] = useState("");
    const [segmentSearch, setSegmentSearch] = useState("");
    const [customerIdInput, setCustomerIdInput] = useState(
        initialConfig.customerIdInput || ""
    );
    const [selectedCollections, setSelectedCollections] = useState(
        initialConfig.selectedCollections || []
    );
    const [selectedProducts, setSelectedProducts] = useState(
        initialConfig.selectedProducts || []
    );
    const [selectedSegments, setSelectedSegments] = useState(
        initialConfig.selectedSegments || []
    );
    const [influencerLoading, setInfluencerLoading] = useState(true);
    const [error, setError] = useState("");
    const [result, setResult] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [campaignRefreshKey, setCampaignRefreshKey] = useState(0);
    const [createdDiscountId, setCreatedDiscountId] = useState(
        editingCampaign?.id || ""
    );
    const existingCouponByInfluencerId = useMemo(
        () =>
            new Map(
                (editingCampaign?.coupons || []).map((coupon) => [
                    String(coupon.influencerId?._id || coupon.influencerId),
                    coupon,
                ])
            ),
        [editingCampaign]
    );
    const existingInfluencerIds = useMemo(
        () => [...existingCouponByInfluencerId.keys()],
        [existingCouponByInfluencerId]
    );

    const collections = useShopifyOptions(
        "collections",
        appliesTo === "collections"
    );
    const products = useShopifyOptions("products", appliesTo === "products", productSearch);
    const segments = useShopifyOptions(
        "customerSegments",
        eligibility === "segments"
    );
    const selectedCustomerIds = useMemo(
        () =>
            [...new Set(
                customerIdInput
                    .split(/[,\s]+/)
                    .map((value) => {
                        const adminUrlId = value.match(/\/customers\/(\d+)/i);
                        return adminUrlId ? adminUrlId[1] : value.trim();
                    })
                    .filter(Boolean)
            )],
        [customerIdInput]
    );

    useEffect(() => {
        let cancelled = false;

        async function loadInfluencers() {
            setInfluencerLoading(true);
            setError("");

            try {
                const data = await fetchInfluencersApi();
                if (!cancelled) {
                    const activeInfluencers = data.filter(
                        (influencer) =>
                            String(influencer.status || "")
                                .trim()
                                .toLowerCase() === "active"
                    );
                    const storedInfluencers = (editingCampaign?.coupons || [])
                        .map((coupon) => coupon.influencerId)
                        .filter(
                            (influencer) =>
                                influencer && typeof influencer === "object"
                        );
                    const byId = new Map(
                        activeInfluencers.map((influencer) => [
                            String(influencer._id || influencer.id),
                            influencer,
                        ])
                    );
                    storedInfluencers.forEach((influencer) => {
                        const id = String(influencer._id || influencer.id);
                        if (!byId.has(id)) byId.set(id, influencer);
                    });
                    setInfluencers([...byId.values()]);
                }
            } catch (loadError) {
                if (!cancelled) {
                    setError(loadError.message || "Unable to load active influencers.");
                }
            } finally {
                if (!cancelled) {
                    setInfluencerLoading(false);
                }
            }
        }

        loadInfluencers();
        return () => {
            cancelled = true;
        };
    }, [editingCampaign]);

    const filteredInfluencers = useMemo(() => {
        const query = search.trim().toLowerCase();
        return influencers.filter((influencer) => {
            const name = String(influencer.name || influencer.fullName || "").toLowerCase();
            const email = String(influencer.email || "").toLowerCase();
            return !query || name.includes(query) || email.includes(query);
        });
    }, [influencers, search]);

    const selectedInfluencers = useMemo(
        () =>
            influencers.filter((influencer) =>
                selectedIds.includes(String(influencer._id || influencer.id))
            ),
        [influencers, selectedIds]
    );
    const activeInfluencers = useMemo(
        () =>
            influencers.filter(
                (influencer) =>
                    String(influencer.status || "").trim().toLowerCase() ===
                    "active"
            ),
        [influencers]
    );
    const selectedCodePreviews = useMemo(
        () => selectedInfluencers
            .map((influencer) => {
                const influencerId = String(influencer._id || influencer.id);
                return (
                    existingCouponByInfluencerId.get(influencerId)?.couponCode ||
                    getInfluencerCodePreview(
                        codePrefix,
                        influencer.name || influencer.fullName,
                        discountValue
                    )
                );
            })
            .filter(Boolean),
        [
            selectedInfluencers,
            existingCouponByInfluencerId,
            codePrefix,
            discountValue,
        ]
    );
    const hasDuplicateCodePreviews =
        new Set(selectedCodePreviews).size !== selectedCodePreviews.length;

    const allVisibleSelected =
        filteredInfluencers.length > 0 &&
        filteredInfluencers.every((influencer) =>
            selectedIds.includes(String(influencer._id || influencer.id))
        );
    const allActiveInfluencersSelected =
        activeInfluencers.length > 0 &&
        activeInfluencers.every((influencer) =>
            selectedIds.includes(String(influencer._id || influencer.id))
        );

    function toggleAllVisible() {
        const visibleIds = filteredInfluencers.map((item) =>
            String(item._id || item.id)
        );
        setSelectedIds((current) =>
            allVisibleSelected
                ? current.filter(
                    (id) =>
                        existingCouponByInfluencerId.has(id) ||
                        !visibleIds.includes(id)
                )
                : [...new Set([...current, ...visibleIds])]
        );
    }

    function toggleInfluencer(id) {
        if (existingCouponByInfluencerId.has(id)) return;
        setSelectedIds((current) =>
            current.includes(id)
                ? current.filter((selectedId) => selectedId !== id)
                : [...current, id]
        );
    }

    function addTag() {
        const tag = tagDraft.trim();
        if (!tag || tags.some((current) => current.toLowerCase() === tag.toLowerCase())) {
            return;
        }
        setTags((current) => [...current, tag]);
        setTagDraft("");
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setError("");
        setResult(null);

        if (!campaignName.trim()) {
            setError("Enter a campaign name.");
            return;
        }
        if (selectedIds.length === 0) {
            setError("Select at least one active influencer.");
            return;
        }
        if (selectedIds.length > 251) {
            setError("Select no more than 251 influencers for one Shopify discount rule.");
            return;
        }
        if (!codePrefix.trim()) {
            setError("Enter a coupon code prefix.");
            return;
        }
        if (!discountValue || Number(discountValue) <= 0 ||
            (discountMethod === "percentage" && Number(discountValue) > 100)) {
            setError(
                discountMethod === "percentage"
                    ? "Enter a percentage between 0 and 100."
                    : "Enter a fixed discount greater than 0."
            );
            return;
        }
        if (hasDuplicateCodePreviews) {
            setError(
                    "Selected influencers create duplicate code previews. Their first three letters must be different."
            );
            return;
        }
        if (endsAt && endsAt <= startsAt) {
            setError("End date must be after start date.");
            return;
        }
        if (
            (appliesTo === "collections" && selectedCollections.length === 0) ||
            (appliesTo === "products" && selectedProducts.length === 0)
        ) {
            setError("Choose at least one collection or product.");
            return;
        }
        if (
            (eligibility === "segments" && selectedSegments.length === 0) ||
            (eligibility === "customers" && selectedCustomerIds.length === 0)
        ) {
            setError("Enter at least one Shopify customer ID.");
            return;
        }
        if (
            minimumRequirement !== "none" &&
            (!minimumRequirementValue ||
                Number(minimumRequirementValue) <= 0 ||
                (minimumRequirement === "quantity" &&
                    !Number.isInteger(Number(minimumRequirementValue))))
        ) {
            setError("Enter a valid minimum purchase amount or quantity.");
            return;
        }
        if (
            limitTotalUses &&
            (!usageLimit || !Number.isInteger(Number(usageLimit)) || Number(usageLimit) < 1)
        ) {
            setError("Enter a whole-number usage limit greater than zero.");
            return;
        }

        try {
            setSubmitting(true);
            const response = await onSubmit?.({
                campaignName: campaignName.trim(),
                codePrefix: codePrefix.trim().replace(/[^a-zA-Z0-9]/g, "").toUpperCase(),
                influencerIds: selectedIds,
                ...(editingCampaign?.id && {
                    editDiscountId: editingCampaign.id,
                }),
                discountMethod,
                discountValue: Number(discountValue),
                startsAt: new Date(startsAt).toISOString(),
                endsAt: endsAt ? new Date(endsAt).toISOString() : null,
                appliesTo,
                collectionIds: selectedCollections.map((item) => item.id),
                productIds: selectedProducts.map((item) => item.id),
                purchaseType,
                eligibility,
                customerSegmentIds: selectedSegments.map((item) => item.id),
                customerIds: selectedCustomerIds,
                minimumRequirement,
                minimumRequirementValue:
                    minimumRequirement === "none"
                        ? null
                        : Number(minimumRequirementValue),
                limitTotalUses,
                usageLimit: limitTotalUses ? Number(usageLimit) : null,
                appliesOncePerCustomer,
                combinesWith,
                tags,
                fixedAmountPerItem,
                preserveEligibility: Boolean(
                    editingCampaign?.config?.preserveEligibility
                ),
                selectedCollections,
                selectedProducts,
                selectedSegments,
                customerIdInput,
            });
            setResult(response);
            if (
                response?.createdCoupons?.length ||
                response?.updatedCoupons?.length
            ) {
                setCampaignRefreshKey((current) => current + 1);
                setCreatedDiscountId(response.shopifyDiscountId || "");
            }
            if (response?.failures?.length) {
                setError(response.message || "Some influencer coupons could not be created.");
            }
        } catch (submitError) {
            setError(submitError.message || "Unable to save influencer discount codes.");
        } finally {
            setSubmitting(false);
        }
    }

    const isLoading = loading || submitting;
    const resultCoupons =
        result?.updatedCoupons?.length > 0
            ? result.updatedCoupons
            : result?.createdCoupons || [];

    return (
        <>
        <form className="create-discount-form influencer-discount-form" onSubmit={handleSubmit}>
            <div className="discount-form-header">
                <div className="discount-type-icon"><Tag size={22} /></div>
                <div className="discount-type-info">
                    <h3>{editingCampaign ? "Edit influencer campaign" : "Amount off products"}</h3>
                    <p>
                        {editingCampaign
                            ? "Update campaign settings and add codes for more active influencers."
                            : "Create one Shopify discount rule with a unique code for each selected active influencer."}
                    </p>
                </div>
                {editingCampaign && (
                    <button
                        type="button"
                        className="discount-campaign-cancel-edit"
                        onClick={onCancelEdit}
                        disabled={isLoading}
                    >
                        Cancel edit
                    </button>
                )}
            </div>

            {error && <div className="discount-form-feedback error" role="alert">{error}</div>}
            {result && (
                <div className="discount-form-feedback success" role="status">
                    <strong>{result.message}</strong>
                    {resultCoupons.length > 0 && <ul>
                        {resultCoupons.map((coupon, index) => {
                            const couponCode = coupon.couponCode;
                            const influencerName =
                                coupon.influencerId?.name ||
                                coupon.influencerName ||
                                `Influencer ${index + 1}`;
                            return (
                                <li key={coupon._id || couponCode}>
                                    {influencerName}: <code>{couponCode}</code>
                                </li>
                            );
                        })}
                    </ul>}
                    {result.refreshError && <span>{result.refreshError}</span>}
                </div>
            )}

            {/* Campaign name and coupon prefix */}
            <div className="discount-form-row">
                <div className="discount-form-group">
                    <label htmlFor="influencer-campaign-name">Campaign name *</label>
                    <input
                        id="influencer-campaign-name"
                        type="text"
                        maxLength={100}
                        value={campaignName}
                        onChange={(event) => setCampaignName(event.target.value)}
                        placeholder="e.g. Winter Sale 2026"
                        required
                    />
                </div>

                <div className="discount-form-group">
                    <label htmlFor="influencer-code-prefix">Coupon code prefix *</label>
                    <input
                        id="influencer-code-prefix"
                        type="text"
                        value={codePrefix}
                        maxLength={20}
                        onChange={(event) =>
                            setCodePrefix(
                                event.target.value
                                    .replace(/[^a-zA-Z0-9]/g, "")
                                    .toUpperCase()
                            )
                        }
                        placeholder="e.g. NSK"
                        required
                    />
                </div>
            </div>

            {/* Discount type and value */}
            <section className="discount-shopify-section">
                <h4>Discount value</h4>
                <div className="discount-form-row">
                    <div className="discount-form-group">
                        <label htmlFor="influencer-discount-method">Discount type *</label>
                        <select
                            id="influencer-discount-method"
                            value={discountMethod}
                            onChange={(event) => setDiscountMethod(event.target.value)}
                        >
                            <option value="percentage">Percentage</option>
                            <option value="fixed">Fixed amount</option>
                        </select>
                    </div>

                    <div className="discount-form-group">
                        <label htmlFor="influencer-discount-value">Discount value *</label>
                        <div className="discount-input-with-symbol">
                            <input
                                id="influencer-discount-value"
                                type="number"
                                min="0.01"
                                max={discountMethod === "percentage" ? "100" : undefined}
                                step="0.01"
                                value={discountValue}
                                onChange={(event) => setDiscountValue(event.target.value)}
                                placeholder={discountMethod === "percentage" ? "10" : "200"}
                                required
                            />
                            <span>{discountMethod === "percentage" ? "%" : "₹"}</span>
                        </div>
                    </div>
                </div>

                {discountMethod === "fixed" && (
                    <div className="discount-form-group">
                        <label htmlFor="influencer-fixed-amount-mode">Apply fixed amount</label>
                        <select
                            id="influencer-fixed-amount-mode"
                            value={fixedAmountPerItem ? "each_item" : "across_items"}
                            onChange={(event) =>
                                setFixedAmountPerItem(event.target.value === "each_item")
                            }
                        >
                            <option value="across_items">Across all eligible items</option>
                            <option value="each_item">To each eligible item</option>
                        </select>
                    </div>
                )}
            </section>

            {/* Active influencer selection */}
            <div className="discount-form-group">
                <label htmlFor="influencer-search">Active influencers *</label>
                <input
                    id="influencer-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by name or email"
                />

                <div className="discount-influencer-toolbar">
                    <span>{selectedIds.length} selected / {activeInfluencers.length} active</span>
                    <button type="button" onClick={toggleAllVisible} disabled={!filteredInfluencers.length}>
                        {allVisibleSelected ? "Clear visible" : "Select visible"}
                    </button>
                </div>

                <label className="discount-checkbox discount-select-all">
                    <input
                        type="checkbox"
                        checked={allActiveInfluencersSelected}
                        onChange={(event) =>
                            setSelectedIds(
                                event.target.checked
                                    ? [...new Set([
                                        ...existingInfluencerIds,
                                        ...influencers
                                            .filter(
                                                (influencer) =>
                                                    String(influencer.status || "")
                                                        .toLowerCase() === "active"
                                            )
                                            .map((influencer) =>
                                                String(influencer._id || influencer.id)
                                            ),
                                    ])]
                                    : existingInfluencerIds
                            )
                        }
                        disabled={influencerLoading || influencers.length === 0}
                    />
                    Select all active influencers ({activeInfluencers.length})
                </label>

                {editingCampaign && (
                    <small className="discount-field-help">
                        Existing influencer codes stay active and keep their current text. The edited prefix applies only to newly added influencers; existing codes cannot be removed individually.
                    </small>
                )}

                <div className="discount-influencer-list">
                    {influencerLoading ? (
                        <p className="discount-influencer-empty">Loading active influencers...</p>
                    ) : filteredInfluencers.length === 0 ? (
                        <p className="discount-influencer-empty">No active influencers found.</p>
                    ) : filteredInfluencers.map((influencer) => {
                        const id = String(influencer._id || influencer.id);
                        const selected = selectedIds.includes(id);
                        const codePreview = getInfluencerCodePreview(
                            codePrefix,
                            influencer.name || influencer.fullName,
                            discountValue
                        );
                        const existingCoupon = existingCouponByInfluencerId.get(id);

                        return (
                            <label className="discount-influencer-option" key={id}>
                                <input
                                    type="checkbox"
                                    checked={selected}
                                    disabled={Boolean(existingCoupon)}
                                    onChange={() => toggleInfluencer(id)}
                                />
                                <span>
                                    <strong>{influencer.name || influencer.fullName || "Unnamed influencer"}</strong>
                                    <small>{influencer.email || "No email available"}</small>
                                    {selected && (
                                        <small className="discount-influencer-code-preview">
                                            {existingCoupon ? "Current code: " : "Preview: "}
                                            {existingCoupon?.couponCode || codePreview ? (
                                                <code>{existingCoupon?.couponCode || codePreview}</code>
                                            ) : (
                                                "Enter prefix and discount to preview"
                                            )}
                                        </small>
                                    )}
                                </span>
                            </label>
                        );
                    })}
                </div>
            </div>

            {/* <section className="discount-shopify-section">
                <h4>Discount code</h4>
                <p className="discount-field-help">
                    Code format: prefix + first 3 letters of the influencer name + discount value.
                    {selectedIds.length > 0 && ` ${selectedIds.length} code(s) will be created.`}
                </p>
                {hasDuplicateCodePreviews && (
                    <div className="discount-form-feedback error" role="alert">
                        Some selected influencers have the same first three letters and would get duplicate codes.
                    </div>
                )}
            </section> */}

            <section className="discount-shopify-section">
                <h4>Applies to</h4>
                <div className="discount-form-row">
                    <div className="discount-form-group">
                        <label htmlFor="influencer-applies-to">Products *</label>
                        <select
                            id="influencer-applies-to"
                            value={appliesTo}
                            onChange={(event) => setAppliesTo(event.target.value)}
                        >
                            <option value="all">All products</option>
                            <option value="collections">Specific collections</option>
                            <option value="products">Specific products</option>
                        </select>
                    </div>
                    <div className="discount-form-group">
                        <label htmlFor="influencer-purchase-type">Purchase type *</label>
                        <select
                            id="influencer-purchase-type"
                            value={purchaseType}
                            onChange={(event) => setPurchaseType(event.target.value)}
                        >
                            <option value="one_time">One-time purchase</option>
                            <option value="subscription">Subscription</option>
                            <option value="both">One-time purchase and subscription</option>
                        </select>
                    </div>
                </div>
                {appliesTo === "collections" && (
                    <MultiSelectField
                        label="Collections"
                        placeholder="Search Shopify collections"
                        items={collections.items}
                        selectedItems={selectedCollections}
                        onChange={setSelectedCollections}
                        search={collectionSearch}
                        onSearch={setCollectionSearch}
                        loading={collections.loading}
                        error={collections.error}
                        pageInfo={collections.pageInfo}
                        onLoadMore={collections.loadMore}
                    />
                )}
                {appliesTo === "products" && (
                    <MultiSelectField
                        label="Products"
                        placeholder="Search Shopify products"
                        items={products.items}
                        selectedItems={selectedProducts}
                        onChange={setSelectedProducts}
                        search={productSearch}
                        onSearch={setProductSearch}
                        loading={products.loading}
                        error={products.error}
                        pageInfo={products.pageInfo}
                        onLoadMore={products.loadMore}
                    />
                )}
            </section>

            <section className="discount-shopify-section">
                <h4>Eligibility</h4>
                <div className="discount-form-group">
                    <label htmlFor="influencer-eligibility">Customers who can use this discount *</label>
                    <select
                        id="influencer-eligibility"
                        value={eligibility}
                        disabled={Boolean(
                            editingCampaign?.config?.preserveEligibility
                        )}
                        onChange={(event) => setEligibility(event.target.value)}
                    >
                        <option value="all">All customers</option>
                        <option value="segments">Specific customer segments</option>
                        <option value="customers">Specific customers</option>
                    </select>
                </div>
                {editingCampaign?.config?.preserveEligibility && (
                    <small className="discount-field-help">
                        Shopify does not expose this campaign's saved customer targeting to this app, so the existing eligibility rule will be preserved unchanged.
                    </small>
                )}
                {eligibility === "segments" && (
                    <MultiSelectField
                        label="Customer segments"
                        placeholder="Search customer segments"
                        items={segments.items}
                        selectedItems={selectedSegments}
                        onChange={setSelectedSegments}
                        search={segmentSearch}
                        onSearch={setSegmentSearch}
                        loading={segments.loading}
                        error={segments.error}
                        pageInfo={segments.pageInfo}
                        onLoadMore={segments.loadMore}
                    />
                )}
                {eligibility === "customers" && (
                    <div className="discount-form-group">
                        <label htmlFor="shopify-customer-ids">Shopify customer IDs *</label>
                        <textarea
                            id="shopify-customer-ids"
                            className="discount-customer-ids-input"
                            value={customerIdInput}
                            onChange={(event) => setCustomerIdInput(event.target.value)}
                            placeholder="Enter customer IDs separated by commas or new lines"
                            rows={3}
                        />
                        <small className="discount-field-help">
                            Use numeric IDs from the Shopify customer page URL or full Shopify customer GIDs.
                            This avoids the Customer-object PII lookup; Shopify validates the IDs when the discount is created.
                        </small>
                    </div>
                )}
            </section>

            <section className="discount-shopify-section">
                <h4>Minimum purchase requirements</h4>
                {[
                    ["none", "No minimum requirements"],
                    ["amount", "Minimum purchase amount"],
                    ["quantity", "Minimum quantity of items"],
                ].map(([value, label]) => (
                    <label className="discount-radio-option" key={value}>
                        <input
                            type="radio"
                            name="influencer-minimum-requirement"
                            value={value}
                            checked={minimumRequirement === value}
                            onChange={() => setMinimumRequirement(value)}
                        />
                        {label}
                    </label>
                ))}
                {minimumRequirement !== "none" && (
                    <div className="discount-form-group discount-minimum-value">
                        <label htmlFor="influencer-minimum-value">
                            {minimumRequirement === "amount"
                                ? "Minimum purchase amount (₹)"
                                : "Minimum item quantity"}
                        </label>
                        <input
                            id="influencer-minimum-value"
                            type="number"
                            min="1"
                            step={minimumRequirement === "amount" ? "0.01" : "1"}
                            value={minimumRequirementValue}
                            onChange={(event) =>
                                setMinimumRequirementValue(event.target.value)
                            }
                            required
                        />
                    </div>
                )}
            </section>

            <section className="discount-shopify-section">
                <h4>Maximum discount uses</h4>
                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        checked={limitTotalUses}
                        onChange={(event) => setLimitTotalUses(event.target.checked)}
                    />
                    Limit number of times this discount can be used in total
                </label>
                {limitTotalUses && (
                    <div className="discount-form-group discount-minimum-value">
                        <label htmlFor="influencer-usage-limit">Total usage limit *</label>
                        <input
                            id="influencer-usage-limit"
                            type="number"
                            min="1"
                            step="1"
                            value={usageLimit}
                            onChange={(event) => setUsageLimit(event.target.value)}
                            required
                        />
                    </div>
                )}
                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        checked={appliesOncePerCustomer}
                        onChange={(event) =>
                            setAppliesOncePerCustomer(event.target.checked)
                        }
                    />
                    Limit to one use per customer
                </label>
                <small className="discount-field-help">
                    Shopify tracks each customer by email or phone number at checkout.
                </small>
            </section>

            <section className="discount-shopify-section">
                <h4>Combinations</h4>
                {[
                    ["productDiscounts", "Combine with product discounts"],
                    ["orderDiscounts", "Combine with order discounts"],
                    ["shippingDiscounts", "Combine with shipping discounts"],
                ].map(([key, label]) => (
                    <label className="discount-checkbox" key={key}>
                        <input
                            type="checkbox"
                            checked={combinesWith[key]}
                            onChange={(event) =>
                                setCombinesWith((current) => ({
                                    ...current,
                                    [key]: event.target.checked,
                                }))
                            }
                        />
                        {label}
                    </label>
                ))}
            </section>

            <section className="discount-shopify-section">
                <h4>Active dates</h4>
                <div className="discount-form-row">
                    <div className="discount-form-group">
                        <label htmlFor="influencer-start-date">Start date *</label>
                        <input
                            id="influencer-start-date"
                            type="datetime-local"
                            value={startsAt}
                            onChange={(event) => setStartsAt(event.target.value)}
                            required
                        />
                    </div>
                    <div className="discount-form-group">
                        <label htmlFor="influencer-end-date">End date</label>
                        <input
                            id="influencer-end-date"
                            type="datetime-local"
                            value={endsAt}
                            min={startsAt}
                            onChange={(event) => setEndsAt(event.target.value)}
                        />
                    </div>
                </div>
            </section>

            <section className="discount-shopify-section">
                <h4>Sales channel access</h4>
                <label className="discount-checkbox is-disabled">
                    <input type="checkbox" disabled />
                    Allow discount to be featured on selected channels
                </label>
                <small className="discount-field-help">
                    Shopify Admin GraphQL does not expose this setting for basic discount codes.
                </small>
            </section>

            <section className="discount-shopify-section">
                <h4>Tags</h4>
                <div className="discount-tag-entry">
                    <input
                        type="text"
                        value={tagDraft}
                        maxLength={255}
                        placeholder="Add tags"
                        onChange={(event) => setTagDraft(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                addTag();
                            }
                        }}
                    />
                    <button type="button" onClick={addTag} disabled={!tagDraft.trim()}>
                        Add tag
                    </button>
                </div>
                {tags.length > 0 && (
                    <div className="discount-selected-chips">
                        {tags.map((tag) => (
                            <span className="discount-selected-chip" key={tag}>
                                {tag}
                                <button
                                    type="button"
                                    aria-label={`Remove tag ${tag}`}
                                    onClick={() =>
                                        setTags((current) =>
                                            current.filter((item) => item !== tag)
                                        )
                                    }
                                >
                                    ×
                                </button>
                            </span>
                        ))}
                    </div>
                )}
            </section>

            <div className="discount-form-footer">
                <button
                    type="button"
                    className="discount-cancel-btn"
                    onClick={editingCampaign ? onCancelEdit : onBack}
                    disabled={isLoading}
                >
                    {editingCampaign ? "Cancel edit" : "Back"}
                </button>
                <button
                    type="submit"
                    className="discount-continue-btn"
                    disabled={isLoading || influencerLoading || influencers.length === 0}
                >
                    {isLoading
                        ? editingCampaign ? "Saving campaign..." : "Creating codes..."
                        : editingCampaign
                            ? "Save campaign"
                            : `Create ${selectedIds.length || ""} discount code${selectedIds.length === 1 ? "" : "s"}`}
                </button>
            </div>
        </form>
        <CampaignCouponsList
            key={campaignRefreshKey}
            refreshKey={campaignRefreshKey}
            initialExpandedCampaignId={createdDiscountId}
            onEditCampaign={onEditCampaign}
            editingCampaignId={editingCampaignId}
        />
        </>
    );
}

function LegacyBasicDiscountForm({
    discountType,
    onSubmit,
    onBack,
    loading = false,
}) {
    const [formData, setFormData] = useState({
        title: "",
        code: "",
        startsAt: new Date().toISOString().slice(0, 16),
        endsAt: "",
        usageLimit: "",
        combinesWithProductDiscounts: false,
        combinesWithOrderDiscounts: false,
        combinesWithShippingDiscounts: false,
    });

    const isCodeDiscount = discountType === "DiscountCodeApp";

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: type === "checkbox" ? checked : value,
        }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();

        if (!formData.title.trim()) {
            alert("Please enter discount title.");
            return;
        }

        if (isCodeDiscount && !formData.code.trim()) {
            alert("Please enter discount code.");
            return;
        }

        if (formData.endsAt && formData.endsAt <= formData.startsAt) {
            alert("End date must be after start date.");
            return;
        }

        const payload = {
            discountType,
            title: formData.title.trim(),
            startsAt: new Date(formData.startsAt).toISOString(),
            endsAt: formData.endsAt
                ? new Date(formData.endsAt).toISOString()
                : null,
            usageLimit: formData.usageLimit
                ? Number(formData.usageLimit)
                : null,
            combinesWith: {
                productDiscounts: formData.combinesWithProductDiscounts,
                orderDiscounts: formData.combinesWithOrderDiscounts,
                shippingDiscounts: formData.combinesWithShippingDiscounts,
            },
            ...(isCodeDiscount && {
                code: formData.code.trim().toUpperCase(),
            }),
        };

        onSubmit?.(payload);
    };

    return (
        <form className="create-discount-form" onSubmit={handleSubmit}>
            <div className="discount-form-header">
                <div className="discount-type-icon">
                    {isCodeDiscount ? (
                        <Tag size={22} />
                    ) : (
                        <Zap size={22} />
                    )}
                </div>

                <div className="discount-type-info">
                    <h3>
                        {isCodeDiscount
                            ? "App Discount Code"
                            : "Automatic App Discount"}
                    </h3>
                    <p>
                        Configure your Shopify Functions based discount.
                    </p>
                </div>
            </div>

            <div className="discount-form-notice">
                <Info size={18} />
                <p>
                    App discounts require a deployed Shopify Functions
                    extension. This form collects discount configuration;
                    the Function must be connected separately.
                </p>
            </div>

            <div className="discount-form-group">
                <label>Discount Title *</label>
                <input
                    type="text"
                    name="title"
                    placeholder="e.g. Influencer Special Discount"
                    value={formData.title}
                    onChange={handleChange}
                    required
                />
            </div>

            {isCodeDiscount && (
                <div className="discount-form-group">
                    <label>Discount Code *</label>
                    <input
                        type="text"
                        name="code"
                        placeholder="e.g. INFLUENCER20"
                        value={formData.code}
                        onChange={handleChange}
                        required
                    />
                </div>
            )}

            <div className="discount-form-row">
                <div className="discount-form-group">
                    <label>Start Date *</label>
                    <input
                        type="datetime-local"
                        name="startsAt"
                        value={formData.startsAt}
                        onChange={handleChange}
                        required
                    />
                </div>

                <div className="discount-form-group">
                    <label>End Date</label>
                    <input
                        type="datetime-local"
                        name="endsAt"
                        value={formData.endsAt}
                        onChange={handleChange}
                        min={formData.startsAt}
                    />
                </div>
            </div>

            <div className="discount-form-group">
                <label>Usage Limit</label>
                <input
                    type="number"
                    name="usageLimit"
                    placeholder="Unlimited"
                    min="1"
                    value={formData.usageLimit}
                    onChange={handleChange}
                />
            </div>

            <div className="discount-form-group">
                <label>Combinations</label>

                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        name="combinesWithProductDiscounts"
                        checked={formData.combinesWithProductDiscounts}
                        onChange={handleChange}
                    />
                    Combine with product discounts
                </label>

                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        name="combinesWithOrderDiscounts"
                        checked={formData.combinesWithOrderDiscounts}
                        onChange={handleChange}
                    />
                    Combine with order discounts
                </label>

                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        name="combinesWithShippingDiscounts"
                        checked={formData.combinesWithShippingDiscounts}
                        onChange={handleChange}
                    />
                    Combine with shipping discounts
                </label>
            </div>

            <div className="discount-form-footer">
                <button
                    type="button"
                    className="discount-cancel-btn"
                    onClick={onBack}
                    disabled={loading}
                >
                    Back
                </button>

                <button
                    type="submit"
                    className="discount-continue-btn"
                    disabled={loading}
                >
                    {loading ? "Creating..." : "Create Discount"}
                </button>
            </div>
        </form>
    );
}

export default function BasicDiscountForm(props) {
    if (props.discountType === "DiscountCodeBasic") {
        return <InfluencerDiscountForm {...props} />;
    }

    return <LegacyBasicDiscountForm {...props} />;
}
