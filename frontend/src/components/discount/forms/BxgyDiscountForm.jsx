import { useEffect, useMemo, useState, useRef } from "react";
import { Tag, Zap, Info, Users, Check } from "lucide-react";
import Swal from "sweetalert2";

import { fetchInfluencersApi } from "../../../services/influencerApi";
import { fetchCollectionsApi } from "../../../services/collectionApi";
import { fetchDiscountFormOptionsApi } from "../../../services/discountApi";

import "./forms.css";

/* =====================================
HELPERS
===================================== */

function localDateTimeValue(date) {
    const localDate = new Date(date);
    localDate.setMinutes(
        localDate.getMinutes() - localDate.getTimezoneOffset()
    );
    return localDate.toISOString().slice(0, 16);
}

function getInfluencerCode(prefix, name, value) {
    const cleanPrefix = String(prefix || "")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toUpperCase();

    const influencerPart =
        String(name || "")
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z]/g, "")
            .toUpperCase()
            .slice(0, 3) || "INF";

    const discountPart = String(value || "100")
        .replace(".", "P")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toUpperCase();

    return `${cleanPrefix}${influencerPart}${discountPart}`;
}

function getInfluencerId(influencer) {
    return String(influencer._id || influencer.id);
}

function createInitialFormData() {
    return {
        title: "",
        code: "",

        buysRequirementType: "quantity",
        buysQuantity: "1",
        buysAmount: "",
        buysItemsSource: "products",
        purchaseType: "one_time",
        buysSearch: "",
        buysSelectedItems: [],

        getsQuantity: "1",
        getsItemsSource: "products",
        getsSearch: "",
        getsSelectedItems: [],

        discountedValueType: "free",
        getsPercentage: "100",
        getsAmountOffEach: "",
        hasMaxUsesPerOrder: false,
        maxUsesPerOrder: "",

        customerEligibility: "all",
        limitTotalUses: false,
        usageLimit: "",
        oncePerCustomer: false,

        combinesWithProductDiscounts: false,
        combinesWithOrderDiscounts: false,
        combinesWithShippingDiscounts: false,

        hasEndDate: false,
        endsAt: "",

        allowFeaturedOnChannels: false,
        tagsInput: "",
        tags: [],
    };
}

/* =====================================
SHOPIFY OPTIONS
===================================== */


function useShopifyOptions(resource, enabled, search = "") {
    const [items, setItems] = useState([]);
    const [pageInfo, setPageInfo] = useState({
        hasNextPage: false,
        endCursor: null,
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [hasSearched, setHasSearched] = useState(false);

    const requestIdRef = useRef(0);

    useEffect(() => {
        const requestId = ++requestIdRef.current;
        let cancelled = false;

        if (!enabled) {
            setItems([]);
            setPageInfo({
                hasNextPage: false,
                endCursor: null,
            });
            setLoading(false);
            setError("");
            setHasSearched(false);
            return;
        }

        const timer = window.setTimeout(async () => {
            setLoading(true);
            setError("");

            try {
                let result;

                if (resource === "collections") {
                    const collections = await fetchCollectionsApi();

                    const query = search.trim().toLowerCase();

                    const filtered = collections.filter((collection) => {
                        const title = String(
                            collection.title || ""
                        ).toLowerCase();

                        return !query || title.includes(query);
                    });

                    result = {
                        options: filtered.map((collection) => ({
                            id: collection.id,
                            title: collection.title,
                            subtitle: `${collection.productsCount || 0} products`,
                            image: collection.image || null,
                        })),
                        pageInfo: {
                            hasNextPage: false,
                            endCursor: null,
                        },
                    };
                } else {
                    result = await fetchDiscountFormOptionsApi(
                        resource,
                        {
                            search: search.trim(),
                        }
                    );
                }

                if (cancelled || requestId !== requestIdRef.current) {
                    return;
                }

                const options = Array.isArray(result?.options)
                    ? result.options
                    : [];

                setItems(options);

                setPageInfo(
                    result?.pageInfo || {
                        hasNextPage: false,
                        endCursor: null,
                    }
                );

                setHasSearched(true);
            } catch (err) {
                if (cancelled || requestId !== requestIdRef.current) {
                    return;
                }

                setError(
                    err.message || "Unable to load Shopify options."
                );

                setItems([]);
                setHasSearched(true);
            } finally {
                if (!cancelled && requestId === requestIdRef.current) {
                    setLoading(false);
                }
            }
        }, resource === "products" ? 500 : 0);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [resource, enabled, search]);

    async function loadMore() {
        if (
            !enabled ||
            !pageInfo.hasNextPage ||
            !pageInfo.endCursor ||
            loading
        ) {
            return;
        }

        const requestId = requestIdRef.current;

        setLoading(true);
        setError("");

        try {
            const result = await fetchDiscountFormOptionsApi(
                resource,
                {
                    search: search.trim(),
                    after: pageInfo.endCursor,
                }
            );

            if (requestId !== requestIdRef.current) return;

            const newOptions = Array.isArray(result?.options)
                ? result.options
                : [];

            setItems((current) => {
                const existingIds = new Set(
                    current.map((item) => item.id)
                );

                return [
                    ...current,
                    ...newOptions.filter(
                        (item) => !existingIds.has(item.id)
                    ),
                ];
            });

            setPageInfo(
                result?.pageInfo || {
                    hasNextPage: false,
                    endCursor: null,
                }
            );
        } catch (err) {
            if (requestId === requestIdRef.current) {
                setError(
                    err.message || "Unable to load more Shopify options."
                );
            }
        } finally {
            if (requestId === requestIdRef.current) {
                setLoading(false);
            }
        }
    }

    return {
        items,
        pageInfo,
        loading,
        error,
        hasSearched,
        loadMore,
    };
}


/* =====================================
SHOPIFY MULTI SELECT
===================================== */

function MultiSelectField({
    label,
    items,
    selectedItems,
    onChange,
    search,
    onSearch,
    loading,
    error,
    pageInfo,
    onLoadMore,
    hasSearched,
}) {
    const visibleItems = items;
    const selectedIds = new Set(
        selectedItems.map((item) => item.id)
    );

    const allSelected =
        visibleItems.length > 0 &&
        visibleItems.every((item) => selectedIds.has(item.id));

    function toggleAll() {
        onChange(
            allSelected
                ? selectedItems.filter(
                    (item) =>
                        !visibleItems.some(
                            (visible) => visible.id === item.id
                        )
                )
                : [
                    ...selectedItems,
                    ...visibleItems.filter(
                        (item) => !selectedIds.has(item.id)
                    ),
                ]
        );
    }

    function toggleItem(item) {
        onChange(
            selectedIds.has(item.id)
                ? selectedItems.filter(
                    (selected) => selected.id !== item.id
                )
                : [...selectedItems, item]
        );
    }

    return (
        <div className="discount-form-group">
            <label>{label} *</label>

            <input
                type="search"
                value={search}
                onChange={(e) => onSearch(e.target.value)}
                placeholder={`Search ${label.toLowerCase()}`}
            />

            {search.trim() && (
                <>
                    <div className="discount-influencer-toolbar">
                        <span>
                            {selectedItems.length} selected
                        </span>

                        <button
                            type="button"
                            onClick={toggleAll}
                            disabled={!visibleItems.length}
                        >
                            {allSelected
                                ? "Clear visible"
                                : "Select visible"}
                        </button>
                    </div>

                    {error && (
                        <div className="discount-form-feedback error">
                            {error}
                        </div>
                    )}

                    <div className="discount-influencer-list">
                       {loading ? (
    <p>Searching products...</p>
) : visibleItems.length === 0 ? (
    <p>
        {hasSearched
            ? "No matching results found."
            : "Start typing to search."}
    </p>
) : (
                            visibleItems.map((item) => (
                                <label
                                    key={item.id}
                                    className="discount-influencer-option"
                                >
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
                                        />
                                    )}

                                    <span>
                                        <strong>{item.title}</strong>
                                        {item.subtitle && (
                                            <small>{item.subtitle}</small>
                                        )}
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
                </>
            )}

            {selectedItems.length > 0 && (
                <div className="discount-selected-chips">
                    {selectedItems.map((item) => (
                        <span
                            key={item.id}
                            className="discount-selected-chip"
                        >
                            {item.title}
                            <button
                                type="button"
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

/* =====================================
MAIN FORM
===================================== */

export default function BuyXGetYDiscountForm({
    discountType = "DiscountAutomaticBxgy",
    onSubmit,
    onBack,
    loading = false,
    existingCoupons = [],
}) {
    const [method, setMethod] = useState(
        discountType === "DiscountCodeBxgy" ? "code" : "automatic"
    );

    const [influencers, setInfluencers] = useState([]);
    const [selectedIds, setSelectedIds] = useState([]);
    const [influencerSearch, setInfluencerSearch] = useState("");
    const [influencerLoading, setInfluencerLoading] = useState(false);
    const [influencerError, setInfluencerError] = useState("");
    const [codePrefix, setCodePrefix] = useState("DMC");
    const [submitError, setSubmitError] = useState("");

    const [formData, setFormData] = useState(() => createInitialFormData());

    const [startsAt, setStartsAt] = useState(
        () => localDateTimeValue(new Date())
    );

    const isCodeMethod = method === "code";
    const isAutomaticMethod = method === "automatic";

    function resetFormInputs() {
        setFormData(createInitialFormData());
        setSelectedIds([]);
        setInfluencerSearch("");
        setCodePrefix("DMC");
        setStartsAt(localDateTimeValue(new Date()));
        setSubmitError("");
    }

    function handleMethodChange(nextMethod) {
        setMethod(nextMethod);
        setSubmitError("");
        if (nextMethod === "automatic") {
            setSelectedIds([]);
            setInfluencerSearch("");
        }
    }

    useEffect(() => {
        if (!isCodeMethod) return;

        let cancelled = false;

        async function loadInfluencers() {
            setInfluencerLoading(true);
            setInfluencerError("");

            try {
                const data = await fetchInfluencersApi();

                if (!cancelled) {
                    const active = (Array.isArray(data) ? data : []).filter(
                        (item) =>
                            String(item.status || "")
                                .trim()
                                .toLowerCase() === "active"
                    );

                    setInfluencers(active);
                }
            } catch (err) {
                if (!cancelled) {
                    setInfluencerError(
                        err.message || "Unable to load influencers."
                    );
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
    }, [isCodeMethod]);

    const existingCouponByInfluencerId = useMemo(() => {
        return new Map(
            existingCoupons.map((coupon) => [
                String(
                    coupon.influencerId?._id ||
                    coupon.influencerId
                ),
                coupon,
            ])
        );
    }, [existingCoupons]);

    const filteredInfluencers = useMemo(() => {
        const query = influencerSearch.trim().toLowerCase();

        return influencers.filter((item) => {
            const name = String(
                item.name || item.fullName || ""
            ).toLowerCase();

            const email = String(item.email || "").toLowerCase();

            return (
                !query ||
                name.includes(query) ||
                email.includes(query)
            );
        });
    }, [influencers, influencerSearch]);

    const selectedInfluencers = useMemo(() => {
        return influencers.filter((item) =>
            selectedIds.includes(getInfluencerId(item))
        );
    }, [influencers, selectedIds]);

    const allVisibleSelected =
        filteredInfluencers.length > 0 &&
        filteredInfluencers.every((item) =>
            selectedIds.includes(getInfluencerId(item))
        );

    function toggleInfluencer(id) {
        if (existingCouponByInfluencerId.has(id)) return;

        setSelectedIds((current) =>
            current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id]
        );
    }

    function toggleAllInfluencers() {
        const selectableIds = filteredInfluencers
            .map(getInfluencerId)
            .filter((id) => !existingCouponByInfluencerId.has(id));

        setSelectedIds((current) =>
            allVisibleSelected
                ? current.filter(
                    (id) => !selectableIds.includes(id)
                )
                : [...new Set([...current, ...selectableIds])]
        );
    }

    const codePreviews = useMemo(() => {
        if (!isCodeMethod) return [];

        return selectedInfluencers.map((influencer) => ({
            influencerId: getInfluencerId(influencer),
            influencerName:
                influencer.name || influencer.fullName || "Influencer",
            couponCode: getInfluencerCode(
                codePrefix,
                influencer.name || influencer.fullName,
                formData.discountedValueType === "percentage"
                    ? formData.getsPercentage
                    : formData.discountedValueType === "amount"
                        ? formData.getsAmountOffEach
                        : "FREE"
            ),
        }));
    }, [
        isCodeMethod,
        selectedInfluencers,
        codePrefix,
        formData.discountedValueType,
        formData.getsPercentage,
        formData.getsAmountOffEach,
    ]);

    const hasDuplicateCodes =
        isCodeMethod &&
        new Set(codePreviews.map((item) => item.couponCode)).size !==
        codePreviews.length;

    const buysCollections = useShopifyOptions(
        "collections",
        formData.buysItemsSource === "collections",
        formData.buysSearch
    );

    const buysProducts = useShopifyOptions(
        "products",
        formData.buysItemsSource === "products",
        formData.buysSearch
    );

    const getsCollections = useShopifyOptions(
        "collections",
        formData.getsItemsSource === "collections",
        formData.getsSearch
    );

    const getsProducts = useShopifyOptions(
        "products",
        formData.getsItemsSource === "products",
        formData.getsSearch
    );

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: type === "checkbox" ? checked : value,

            ...(name === "buysItemsSource"
                ? {
                    buysSelectedItems: [],
                    buysSearch: "",
                }
                : {}),

            ...(name === "getsItemsSource"
                ? {
                    getsSelectedItems: [],
                    getsSearch: "",
                }
                : {}),
        }));
    };

    function commitTag() {
        const tag = formData.tagsInput.replace(/,/g, "").trim();

        if (
            tag &&
            !formData.tags.some(
                (item) => item.toLowerCase() === tag.toLowerCase()
            )
        ) {
            setFormData((prev) => ({
                ...prev,
                tags: [...prev.tags, tag],
                tagsInput: "",
            }));
        } else {
            setFormData((prev) => ({
                ...prev,
                tagsInput: "",
            }));
        }
    }

    function removeTag(tag) {
        setFormData((prev) => ({
            ...prev,
            tags: prev.tags.filter((item) => item !== tag),
        }));
    }

    function renderDiscountedValueSection() {
        return (
            <section className="discount-shopify-section">
                <h4>At a discounted value</h4>

                <div className="discount-radio-group">
                    {[
                        ["percentage", "Percentage"],
                        ["amount", "Amount off each"],
                        ["free", "Free"],
                    ].map(([value, label]) => (
                        <label
                            className="discount-radio-option"
                            key={value}
                        >
                            <input
                                type="radio"
                                name="discountedValueType"
                                value={value}
                                checked={formData.discountedValueType === value}
                                onChange={handleChange}
                            />
                            {label}
                        </label>
                    ))}
                </div>

                {formData.discountedValueType === "percentage" && (
                    <div className="discount-form-group">
                        <label>Discount percentage *</label>
                        <input
                            type="number"
                            min="0.01"
                            max="100"
                            step="0.01"
                            name="getsPercentage"
                            value={formData.getsPercentage}
                            onChange={handleChange}
                        />
                    </div>
                )}

                {formData.discountedValueType === "amount" && (
                    <div className="discount-form-group">
                        <label>Amount off each *</label>
                        <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            name="getsAmountOffEach"
                            value={formData.getsAmountOffEach}
                            onChange={handleChange}
                        />
                    </div>
                )}

                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        name="hasMaxUsesPerOrder"
                        checked={formData.hasMaxUsesPerOrder}
                        onChange={handleChange}
                    />
                    Set a maximum number of uses per order
                </label>

                {formData.hasMaxUsesPerOrder && (
                    <div className="discount-form-group">
                        <label>Maximum uses per order *</label>
                        <input
                            type="number"
                            min="1"
                            name="maxUsesPerOrder"
                            value={formData.maxUsesPerOrder}
                            onChange={handleChange}
                        />
                    </div>
                )}
            </section>
        );
    }

    async function handleSubmit(e) {
        e.preventDefault();
        setSubmitError("");

        if (!formData.title.trim()) {
            setSubmitError(
                isAutomaticMethod
                    ? "Please enter a discount title for the automatic discount."
                    : "Please enter campaign name."
            );
            return;
        }

        if (isCodeMethod) {
            if (!codePrefix.trim()) {
                setSubmitError("Enter coupon code prefix.");
                return;
            }

            if (!selectedIds.length) {
                setSubmitError("Select at least one active influencer.");
                return;
            }

            if (hasDuplicateCodes) {
                setSubmitError(
                    "Duplicate coupon codes found. Select influencers with different first three letters."
                );
                return;
            }
        }

        if (
            formData.buysRequirementType === "quantity" &&
            Number(formData.buysQuantity) <= 0
        ) {
            setSubmitError("Enter a valid Customer buys quantity.");
            return;
        }

        if (
            formData.buysRequirementType === "amount" &&
            Number(formData.buysAmount) <= 0
        ) {
            setSubmitError("Enter a valid Customer buys amount.");
            return;
        }

        if (!formData.buysSelectedItems.length) {
            setSubmitError("Select at least one Customer buys product or collection.");
            return;
        }

        if (
            !formData.getsQuantity ||
            Number(formData.getsQuantity) <= 0
        ) {
            setSubmitError("Enter a valid Customer gets quantity.");
            return;
        }

        if (!formData.getsSelectedItems.length) {
            setSubmitError("Select at least one Customer gets product or collection.");
            return;
        }

        if (
            formData.discountedValueType === "percentage" &&
            (
                Number(formData.getsPercentage) <= 0 ||
                Number(formData.getsPercentage) > 100
            )
        ) {
            setSubmitError("Percentage must be between 0 and 100.");
            return;
        }

        if (
            formData.discountedValueType === "amount" &&
            Number(formData.getsAmountOffEach) <= 0
        ) {
            setSubmitError("Enter a valid amount off each item.");
            return;
        }

        if (
            formData.hasMaxUsesPerOrder &&
            (!Number.isInteger(Number(formData.maxUsesPerOrder)) ||
                Number(formData.maxUsesPerOrder) <= 0)
        ) {
            setSubmitError("Enter a valid maximum uses per order.");
            return;
        }

        if (
            formData.limitTotalUses &&
            (!Number.isInteger(Number(formData.usageLimit)) ||
                Number(formData.usageLimit) <= 0)
        ) {
            setSubmitError("Enter a valid total usage limit.");
            return;
        }

        if (
            formData.hasEndDate &&
            formData.endsAt &&
            formData.endsAt <= startsAt
        ) {
            setSubmitError("End date must be after start date.");
            return;
        }

        const payload = {
            discountType: isAutomaticMethod
                ? "DiscountAutomaticBxgy"
                : "DiscountCodeBxgy",

            method,

            title: formData.title.trim(),

            ...(isCodeMethod && {
                codePrefix: codePrefix.trim().toUpperCase(),
                influencerIds: selectedIds,
                influencerCoupons: codePreviews,
            }),

            customerBuys: {
                requirementType: formData.buysRequirementType,

                ...(formData.buysRequirementType === "quantity"
                    ? {
                        quantity: Number(formData.buysQuantity),
                    }
                    : {
                        minimumPurchaseAmount: Number(formData.buysAmount),
                    }),

                itemsSource: formData.buysItemsSource,
                purchaseType: formData.purchaseType,
                items: formData.buysSelectedItems,

                ...(formData.buysItemsSource === "collections"
                    ? {
                        collectionIds: formData.buysSelectedItems.map(
                            (item) => item.id
                        ),
                    }
                    : {
                        productIds: formData.buysSelectedItems.map(
                            (item) => item.id
                        ),
                    }),
            },

            customerGets: {
                quantity: Number(formData.getsQuantity),
                itemsSource: formData.getsItemsSource,
                items: formData.getsSelectedItems,

                ...(formData.getsItemsSource === "collections"
                    ? {
                        collectionIds: formData.getsSelectedItems.map(
                            (item) => item.id
                        ),
                    }
                    : {
                        productIds: formData.getsSelectedItems.map(
                            (item) => item.id
                        ),
                    }),

                value:
                    formData.discountedValueType === "free"
                        ? { percentage: 1 }
                        : formData.discountedValueType === "percentage"
                            ? {
                                percentage:
                                    Number(formData.getsPercentage) / 100,
                            }
                            : {
                                discountAmount: {
                                    amount: Number(formData.getsAmountOffEach),
                                    appliesOnEachItem: true,
                                },
                            },

                maxUsesPerOrder: formData.hasMaxUsesPerOrder
                    ? Number(formData.maxUsesPerOrder)
                    : null,
            },

            context: {
                customerEligibility: formData.customerEligibility,
            },

            usageLimit: formData.limitTotalUses
                ? Number(formData.usageLimit)
                : null,

            appliesOncePerCustomer: formData.oncePerCustomer,

            combinesWith: {
                productDiscounts: formData.combinesWithProductDiscounts,
                orderDiscounts: formData.combinesWithOrderDiscounts,
                shippingDiscounts: formData.combinesWithShippingDiscounts,
            },

            startsAt: new Date(startsAt).toISOString(),

            endsAt:
                formData.hasEndDate && formData.endsAt
                    ? new Date(formData.endsAt).toISOString()
                    : null,

            salesChannelAccess: {
                allowFeaturedOnSelectedChannels:
                    formData.allowFeaturedOnChannels,
            },

            tags: formData.tags,
        };

        try {
            await onSubmit?.(payload);

            resetFormInputs();

            await Swal.fire({
                icon: "success",
                title: "Success",
                text: isCodeMethod
                    ? "code campaign created successfully"
                    : "discount created successfully",
                confirmButtonText: "OK",
            });
        } catch (err) {
            setSubmitError(
                err.message || "Unable to save Buy X Get Y discount."
            );
        }
    }

    const isLoading = loading;

    return (
        <form
            className="create-discount-form"
            onSubmit={handleSubmit}
        >
            <div className="discount-form-header">
                <div className="discount-type-icon">
                    {isCodeMethod ? <Tag size={22} /> : <Zap size={22} />}
                </div>

                <div className="discount-type-info">
                    <h3>Buy X get Y</h3>
                    <p>
                        {isCodeMethod
                            ? "Discount code · Product discount"
                            : "Automatic discount · Product discount"}
                    </p>
                </div>
            </div>

            {submitError && (
                <div className="discount-form-feedback error" role="alert">
                    {submitError}
                </div>
            )}

            <div className="discount-form-group">
                <label>Method</label>

                <div className="discount-method-toggle">
                    <button
                        type="button"
                        className={method === "automatic" ? "active" : ""}
                        onClick={() => handleMethodChange("automatic")}
                    >
                        Automatic discount
                    </button>

                    <button
                        type="button"
                        className={method === "code" ? "active" : ""}
                        onClick={() => handleMethodChange("code")}
                    >
                        Discount code
                    </button>
                </div>
            </div>

            {isAutomaticMethod && (
                <section className="discount-shopify-section">
                    <h4>Automatic discount details</h4>

                    <div className="discount-form-group">
                        <label>Title *</label>
                        <input
                            type="text"
                            name="title"
                            value={formData.title}
                            onChange={handleChange}
                            placeholder="e.g. Buy 2 Get 1 Free"
                            required
                        />
                        <small>
                            Customers will see this in their cart and at checkout.
                        </small>
                    </div>
                </section>
            )}

            {isCodeMethod && (
                <section className="discount-shopify-section">
                    <h4>
                        <Users size={17} /> Influencer coupons
                    </h4>

                    <div className="discount-form-row">
                        <div className="discount-form-group">
                            <label>Campaign *</label>

                            <input
                                type="text"
                                name="title"
                                value={formData.title}
                                onChange={handleChange}
                                placeholder="Buy 2 Get 1 Free"
                                required
                            />
                        </div>

                        <div className="discount-form-group">
                            <label>Coupon code prefix *</label>

                            <input
                                type="text"
                                value={codePrefix}
                                maxLength={20}
                                onChange={(e) =>
                                    setCodePrefix(
                                        e.target.value
                                            .replace(/[^a-zA-Z0-9]/g, "")
                                            .toUpperCase()
                                    )
                                }
                                placeholder="e.g. DMC"
                                required
                            />
                        </div>
                    </div>

                    {renderDiscountedValueSection()}

                    <div className="discount-form-group">
                        <label>Search influencers *</label>

                        <input
                            type="search"
                            value={influencerSearch}
                            onChange={(e) =>
                                setInfluencerSearch(e.target.value)
                            }
                            placeholder="Search by name or email..."
                        />
                    </div>

                    <div className="discount-influencer-toolbar">
                        <span>
                            {selectedIds.length} selected / {influencers.length} active
                        </span>

                        <button
                            type="button"
                            onClick={toggleAllInfluencers}
                            disabled={
                                influencerLoading ||
                                !filteredInfluencers.length
                            }
                        >
                            {allVisibleSelected
                                ? "Clear visible"
                                : "Select all visible"}
                        </button>
                    </div>

                    {influencerError && (
                        <div className="discount-form-feedback error">
                            {influencerError}
                        </div>
                    )}

                    <div className="discount-influencer-list">
                        {influencerLoading ? (
                            <p className="discount-influencer-empty">
                                Loading active influencers...
                            </p>
                        ) : filteredInfluencers.length === 0 ? (
                            <p className="discount-influencer-empty">
                                No active influencers found.
                            </p>
                        ) : (
                            filteredInfluencers.map((influencer) => {
                                const id = getInfluencerId(influencer);

                                const alreadyAssigned =
                                    existingCouponByInfluencerId.has(id);

                                const checked = selectedIds.includes(id);

                                return (
                                    <label
                                        key={id}
                                        className="discount-influencer-option"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            disabled={alreadyAssigned}
                                            onChange={() =>
                                                toggleInfluencer(id)
                                            }
                                        />

                                        <span>
                                            <strong>
                                                {influencer.name ||
                                                    influencer.fullName}
                                            </strong>

                                            <small>
                                                {influencer.email || ""}
                                            </small>
                                        </span>

                                        {alreadyAssigned ? (
                                            <span className="discount-influencer-status">
                                                Already assigned
                                            </span>
                                        ) : checked ? (
                                            <Check size={17} />
                                        ) : null}
                                    </label>
                                );
                            })
                        )}
                    </div>

                    {codePreviews.length > 0 && (
                        <div className="discount-code-preview">
                            <h4>Generated coupon codes</h4>

                            {codePreviews.map((item) => (
                                <div
                                    className="discount-code-preview-row"
                                    key={item.influencerId}
                                >
                                    <span>{item.influencerName}</span>

                                    <code>{item.couponCode}</code>
                                </div>
                            ))}
                        </div>
                    )}

                    {hasDuplicateCodes && (
                        <div className="discount-form-feedback error">
                            Duplicate coupon codes found. Choose influencers
                            with different first three letters or change prefix.
                        </div>
                    )}
                </section>
            )}

            <div className="discount-form-notice">
                <Info size={18} />
                <p>
                    {isCodeMethod
                        ? "Each selected influencer will have a unique coupon code."
                        : "This discount will apply automatically when cart requirements are met."}
                </p>
            </div>

            <section className="discount-shopify-section">
                <h4>Customer buys</h4>

                <div className="discount-radio-group">
                    <label className="discount-radio-option">
                        <input
                            type="radio"
                            name="buysRequirementType"
                            value="quantity"
                            checked={formData.buysRequirementType === "quantity"}
                            onChange={handleChange}
                        />
                        Minimum quantity of items
                    </label>

                    <label className="discount-radio-option">
                        <input
                            type="radio"
                            name="buysRequirementType"
                            value="amount"
                            checked={formData.buysRequirementType === "amount"}
                            onChange={handleChange}
                        />
                        Minimum purchase amount
                    </label>
                </div>

                <div className="discount-form-row">
                    {formData.buysRequirementType === "quantity" ? (
                        <div className="discount-form-group">
                            <label>Quantity *</label>
                            <input
                                type="number"
                                min="1"
                                name="buysQuantity"
                                value={formData.buysQuantity}
                                onChange={handleChange}
                            />
                        </div>
                    ) : (
                        <div className="discount-form-group">
                            <label>Minimum purchase amount *</label>
                            <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                name="buysAmount"
                                value={formData.buysAmount}
                                onChange={handleChange}
                            />
                        </div>
                    )}

                    <div className="discount-form-group">
                        <label>Any items from</label>
                        <select
                            name="buysItemsSource"
                            value={formData.buysItemsSource}
                            onChange={handleChange}
                        >
                            <option value="products">Specific products</option>
                            <option value="collections">Specific collections</option>
                        </select>
                    </div>
                </div>

                <div className="discount-form-group">
                    <label>Purchase type</label>
                    <select
                        name="purchaseType"
                        value={formData.purchaseType}
                        onChange={handleChange}
                    >
                        <option value="one_time">One-time purchase</option>
                        <option value="subscription">Subscription</option>
                        <option value="both">Both</option>
                    </select>
                </div>

                {formData.buysItemsSource === "collections" ? (
                    <MultiSelectField
                        label="Collections"
                        items={buysCollections.items}
                        selectedItems={formData.buysSelectedItems}
                        onChange={(items) =>
                            setFormData((prev) => ({
                                ...prev,
                                buysSelectedItems: items,
                            }))
                        }
                        search={formData.buysSearch}
                        onSearch={(value) =>
                            setFormData((prev) => ({
                                ...prev,
                                buysSearch: value,
                            }))
                        }
                        loading={buysCollections.loading}
                        error={buysCollections.error}
                        pageInfo={buysCollections.pageInfo}
                        onLoadMore={buysCollections.loadMore}
                    />
                ) : (
                    <MultiSelectField
                        label="Products"
                        items={buysProducts.items}
                        selectedItems={formData.buysSelectedItems}
                        onChange={(items) =>
                            setFormData((prev) => ({
                                ...prev,
                                buysSelectedItems: items,
                            }))
                        }
                        search={formData.buysSearch}
                        onSearch={(value) =>
                            setFormData((prev) => ({
                                ...prev,
                                buysSearch: value,
                            }))
                        }
                        loading={buysProducts.loading}
                        error={buysProducts.error}
                        pageInfo={buysProducts.pageInfo}
                        onLoadMore={buysProducts.loadMore}
                    />
                )}
            </section>

            <section className="discount-shopify-section">
                <h4>Customer gets</h4>

                <div className="discount-form-row">
                    <div className="discount-form-group">
                        <label>Quantity *</label>
                        <input
                            type="number"
                            min="1"
                            name="getsQuantity"
                            value={formData.getsQuantity}
                            onChange={handleChange}
                        />
                    </div>

                    <div className="discount-form-group">
                        <label>Any items from</label>
                        <select
                            name="getsItemsSource"
                            value={formData.getsItemsSource}
                            onChange={handleChange}
                        >
                            <option value="products">Specific products</option>
                            <option value="collections">Specific collections</option>
                        </select>
                    </div>
                </div>

                {formData.getsItemsSource === "collections" ? (
                    <MultiSelectField
                        label="Collections"
                        items={getsCollections.items}
                        selectedItems={formData.getsSelectedItems}
                        onChange={(items) =>
                            setFormData((prev) => ({
                                ...prev,
                                getsSelectedItems: items,
                            }))
                        }
                        search={formData.getsSearch}
                        onSearch={(value) =>
                            setFormData((prev) => ({
                                ...prev,
                                getsSearch: value,
                            }))
                        }
                        loading={getsCollections.loading}
                        error={getsCollections.error}
                        pageInfo={getsCollections.pageInfo}
                        onLoadMore={getsCollections.loadMore}
                    />
                ) : (
                    <MultiSelectField
                        label="Products"
                        items={getsProducts.items}
                        selectedItems={formData.getsSelectedItems}
                        onChange={(items) =>
                            setFormData((prev) => ({
                                ...prev,
                                getsSelectedItems: items,
                            }))
                        }
                        search={formData.getsSearch}
                        onSearch={(value) =>
                            setFormData((prev) => ({
                                ...prev,
                                getsSearch: value,
                            }))
                        }
                        loading={getsProducts.loading}
                        error={getsProducts.error}
                        pageInfo={getsProducts.pageInfo}
                        onLoadMore={getsProducts.loadMore}
                    />
                )}
            </section>

            {isAutomaticMethod && renderDiscountedValueSection()}

            <div className="discount-form-group">
                <label>Eligibility</label>
                <select
                    name="customerEligibility"
                    value={formData.customerEligibility}
                    onChange={handleChange}
                >
                    <option value="all">All customers</option>
                    <option value="specific">Specific customers</option>
                    <option value="segments">Specific customer segments</option>
                </select>
            </div>

            <div className="discount-form-group">
                <label>Maximum discount uses</label>

                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        name="limitTotalUses"
                        checked={formData.limitTotalUses}
                        onChange={handleChange}
                    />
                    Limit total uses
                </label>

                {formData.limitTotalUses && (
                    <input
                        type="number"
                        min="1"
                        name="usageLimit"
                        value={formData.usageLimit}
                        onChange={handleChange}
                    />
                )}

                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        name="oncePerCustomer"
                        checked={formData.oncePerCustomer}
                        onChange={handleChange}
                    />
                    Limit to one use per customer
                </label>
            </div>

            <div className="discount-form-group">
                <label>Combinations</label>

                {[
                    ["combinesWithProductDiscounts", "Product discounts"],
                    ["combinesWithOrderDiscounts", "Order discounts"],
                    ["combinesWithShippingDiscounts", "Shipping discounts"],
                ].map(([name, label]) => (
                    <label className="discount-checkbox" key={name}>
                        <input
                            type="checkbox"
                            name={name}
                            checked={formData[name]}
                            onChange={handleChange}
                        />
                        Combine with {label.toLowerCase()}
                    </label>
                ))}
            </div>

            <section className="discount-shopify-section">
                <h4>Schedule</h4>

                <div className="discount-form-row">
                    <div className="discount-form-group">
                        <label>Start date *</label>
                        <input
                            type="datetime-local"
                            value={startsAt}
                            onChange={(e) => setStartsAt(e.target.value)}
                            required
                        />
                    </div>

                    <div className="discount-form-group">
                        <label className="discount-checkbox">
                            <input
                                type="checkbox"
                                name="hasEndDate"
                                checked={formData.hasEndDate}
                                onChange={handleChange}
                            />
                            Set end date
                        </label>

                        {formData.hasEndDate && (
                            <input
                                type="datetime-local"
                                name="endsAt"
                                min={startsAt}
                                value={formData.endsAt}
                                onChange={handleChange}
                            />
                        )}
                    </div>
                </div>
            </section>

            <div className="discount-form-group">
                <label className="discount-checkbox">
                    <input
                        type="checkbox"
                        name="allowFeaturedOnChannels"
                        checked={formData.allowFeaturedOnChannels}
                        onChange={handleChange}
                    />
                    Allow discount to be featured on selected channels
                </label>
            </div>

            <div className="discount-form-group">
                <label>Tags</label>

                <div className="discount-tag-entry">
                    <input
                        name="tagsInput"
                        value={formData.tagsInput}
                        onChange={handleChange}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === ",") {
                                e.preventDefault();
                                commitTag();
                            }
                        }}
                        placeholder="Add tags"
                    />

                    <button
                        type="button"
                        onClick={commitTag}
                        disabled={!formData.tagsInput.trim()}
                    >
                        Add
                    </button>
                </div>

                <div className="discount-selected-chips">
                    {formData.tags.map((tag) => (
                        <span className="discount-selected-chip" key={tag}>
                            {tag}
                            <button
                                type="button"
                                onClick={() => removeTag(tag)}
                            >
                                ×
                            </button>
                        </span>
                    ))}
                </div>
            </div>

            <div className="discount-form-footer">
                <button
                    type="button"
                    className="discount-cancel-btn"
                    onClick={onBack}
                    disabled={isLoading}
                >
                    Back
                </button>

                <button
                    type="submit"
                    className="discount-continue-btn"
                    disabled={
                        isLoading ||
                        (isCodeMethod &&
                            (!selectedIds.length || hasDuplicateCodes))
                    }
                >
                    {isLoading ? "Saving..." : "Save discount"}
                </button>
            </div>
        </form>
    );
}