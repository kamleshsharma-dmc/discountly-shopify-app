
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import SearchSelect from "../platform/SearchSelect";

import {
    fetchInfluencersApi,
    createInfluencerApi,
    updateInfluencerApi,
    updateInfluencerStatusApi,
} from "../../services/influencerApi";

import { fetchInfluencerSalesReportApi } from "../../services/influencerReportApi";

import { influencerSchema } from "../validations/influencerSchema";
import InfluencerDetails from "./InfluencerDetails";
import ImportInfluencersModal from "./ImportInfluencersModal";
import { AVATAR_ACCEPT, fileToAvatarDataUrl, isSafeAvatar } from "./avatarImage";

const EMPTY_STATS = { totalOrders: 0, paidOrders: 0, totalSales: 0 };

const AVATAR_COLORS = [
    ["#ede9fe", "#5b4dcc"],
    ["#dbeafe", "#1d4ed8"],
    ["#dcfce7", "#15803d"],
    ["#fef3c7", "#b45309"],
    ["#fce7f3", "#be185d"],
    ["#e0f2fe", "#0369a1"],
];

function initialsOf(name) {
    const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] || "?") + (parts[1]?.[0] || "")).toUpperCase();
}

function avatarColors(name) {
    let hash = 0;
    for (const ch of String(name || "")) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function formatINR(value) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    }).format(Number(value) || 0);
}

function formatCount(value) {
    return new Intl.NumberFormat("en-IN").format(Number(value) || 0);
}

function safeProfileUrl(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
    } catch {
        return null;
    }
}

export default function InfluencerList() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const [influencers, setInfluencers] = useState([]);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const [search, setSearch] = useState("");
    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [showImport, setShowImport] = useState(false);

    // SELECTED INFLUENCER DETAILS
    const [selectedInfluencer, setSelectedInfluencer] = useState(null);

    // FILTERS (left panel) + SORT
    const [statusFilter, setStatusFilter] = useState("All");
    const [platformFilter, setPlatformFilter] = useState([]);
    const [onlyWithCoupons, setOnlyWithCoupons] = useState(false);
    const [onlyWithSales, setOnlyWithSales] = useState(false);
    const [sortBy, setSortBy] = useState("newest");
    const [showFilters, setShowFilters] = useState(false);
    const filterMenuRef = useRef(null);

    // Filter dropdown: bahar click ya Escape par band
    useEffect(() => {
        if (!showFilters) return undefined;
        const onDown = (e) => { if (!filterMenuRef.current?.contains(e.target)) setShowFilters(false); };
        const onKey = (e) => { if (e.key === "Escape") setShowFilters(false); };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [showFilters]);

    // Per-influencer orders / sales (influencer-reports/sales se)
    const [salesById, setSalesById] = useState({});

    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);

    const [formData, setFormData] = useState({
        name: "",
        email: "",
        contactNumber: "",
        status: "Active",
        platform: "",
        handle: "",
        profileUrl: "",
        notes: "",
        avatar: "",
    });

    const [errors, setErrors] = useState({});
    const [avatarProcessing, setAvatarProcessing] = useState(false);

    useEffect(() => {
        fetchInfluencers();
    }, []);

    // Sidebar "Influencers -> Import" seedha import modal kholta hai
    useEffect(() => {
        if (searchParams.get("import") === "1") {
            setShowImport(true);
            setSearchParams({}, { replace: true });
        }
    }, [searchParams, setSearchParams]);

    // ========================================
    // GET ALL INFLUENCERS
    // ========================================

    const fetchInfluencers = async () => {
        try {
            setLoading(true);

            const data = await fetchInfluencersApi();

            setInfluencers(data);
        } catch (error) {
            console.error("Fetch influencers error:", error);
            alert(error.message);
        } finally {
            setLoading(false);
        }

        // Orders / sales alag se laao; fail ho to list phir bhi chale
        try {
            const report = await fetchInfluencerSalesReportApi();
            const map = {};

            (report?.influencers || []).forEach((row) => {
                map[String(row.influencerId)] = {
                    totalOrders: Number(row.totalOrders) || 0,
                    paidOrders: Number(row.paidOrders) || 0,
                    totalSales: Number(row.totalSales) || 0,
                };
            });

            setSalesById(map);
        } catch (error) {
            console.warn("Influencer sales report unavailable:", error.message);
        }
    };

    // ========================================
    // HANDLE INPUT CHANGES
    // ========================================

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));

        setErrors((prev) => ({
            ...prev,
            [name]: "",
        }));
    };

    // ========================================
    // OPEN ADD MODAL
    // ========================================

    const handleAdd = () => {
        setEditingId(null);
        setErrors({});

        setFormData({
            name: "",
            email: "",
            contactNumber: "",
            status: "Active",
            platform: "",
            handle: "",
            profileUrl: "",
            notes: "",
            avatar: "",
        });

        setShowModal(true);
    };

    // ========================================
    // OPEN EDIT MODAL
    // ========================================

    const handleEdit = (influencer) => {
        setEditingId(influencer._id);

        setFormData({
            name: influencer.name || "",
            email: influencer.email || "",
            contactNumber: influencer.contactNumber || "",
            status: influencer.status || "Active",
            platform: influencer.platform || "",
            handle: influencer.handle || "",
            profileUrl: influencer.profileUrl || "",
            notes: influencer.notes || "",
            avatar: influencer.avatar || "",
        });

        setErrors({});
        setShowModal(true);
    };

    // ========================================
    // PROFILE PHOTO (DP)
    // ========================================

    const handleAvatarChange = async (e) => {
        const file = e.target.files?.[0];
        // Same file dobara chun sakein
        e.target.value = "";
        if (!file) return;

        try {
            setAvatarProcessing(true);
            const avatar = await fileToAvatarDataUrl(file);
            setFormData((prev) => ({ ...prev, avatar }));
            setErrors((prev) => ({ ...prev, avatar: "" }));
        } catch (error) {
            setErrors((prev) => ({ ...prev, avatar: error.message }));
        } finally {
            setAvatarProcessing(false);
        }
    };

    const removeAvatar = () => {
        setFormData((prev) => ({ ...prev, avatar: "" }));
        setErrors((prev) => ({ ...prev, avatar: "" }));
    };

    // ========================================
    // CLOSE FORM PAGE
    // ========================================

    const closeForm = () => {
        if (submitting) return;
        setShowModal(false);
        setEditingId(null);
        setErrors({});
    };

    // Form page khulte hi upar scroll karo
    useEffect(() => {
        if (showModal) window.scrollTo({ top: 0 });
    }, [showModal]);

    // ========================================
    // CREATE / UPDATE INFLUENCER
    // ========================================

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (submitting || avatarProcessing) return;

        const result = influencerSchema.safeParse({
            ...formData,
            name: formData.name.trim(),
            email: formData.email.trim(),
            contactNumber: formData.contactNumber.trim(),
        });

        if (!result.success) {
            const fieldErrors = {};

            result.error.issues.forEach((issue) => {
                const field = issue.path[0];

                if (field && !fieldErrors[field]) {
                    fieldErrors[field] = issue.message;
                }
            });

            setErrors(fieldErrors);
            return;
        }

        try {
            setSubmitting(true);
            setErrors({});

            const payload = result.data;

            if (editingId) {
                await updateInfluencerApi(editingId, payload);
                alert("Influencer updated successfully");
            } else {
                await createInfluencerApi(payload);
                alert("Influencer created successfully");
            }

            setShowModal(false);
            setEditingId(null);

            await fetchInfluencers();
        } catch (error) {
            console.error("Save influencer error:", error);

            if (error.errors && typeof error.errors === "object") {
                setErrors(error.errors);
            } else {
                alert(error.message);
            }
        } finally {
            setSubmitting(false);
        }
    };

    // ========================================
    // ACTIVATE / DEACTIVATE INFLUENCER
    // ========================================

    const handleStatusChange = async (influencer) => {
        const newStatus =
            influencer.status === "Active" ? "Inactive" : "Active";

        try {
            await updateInfluencerStatusApi(
                influencer._id,
                newStatus
            );

            await fetchInfluencers();
        } catch (error) {
            console.error("Status update error:", error);
            alert(error.message);
        }
    };

    // ========================================
    // OPEN INFLUENCER COUPONS PAGE
    // ========================================

    const handleViewCoupons = (influencer) => {
        navigate(`/influencers/${influencer._id}/coupons`, {
            state: {
                influencer,
            },
        });
    };

    // ========================================
    // SEARCH + FILTER + SORT INFLUENCERS
    // ========================================

    const statsFor = (influencer) =>
        salesById[String(influencer._id)] || EMPTY_STATS;

    // Filters mein sirf woh platforms dikhao jo data mein hain
    const platformOptions = Array.from(
        new Set(influencers.map((i) => i.platform).filter(Boolean))
    ).sort();

    const searchValue = search.toLowerCase().trim();

    const filteredInfluencers = influencers
        .filter((influencer) => {
            const stats = statsFor(influencer);

            const matchesSearch =
                !searchValue ||
                [
                    influencer.name,
                    influencer.email,
                    influencer.contactNumber,
                    influencer.handle,
                    influencer.platform,
                    influencer.notes,
                ].some((value) =>
                    String(value || "").toLowerCase().includes(searchValue)
                );

            const matchesStatus =
                statusFilter === "All" || influencer.status === statusFilter;

            const matchesPlatform =
                platformFilter.length === 0 ||
                platformFilter.includes(influencer.platform);

            const matchesCoupons =
                !onlyWithCoupons || (influencer.couponCount ?? 0) > 0;

            const matchesSales = !onlyWithSales || stats.totalOrders > 0;

            return (
                matchesSearch &&
                matchesStatus &&
                matchesPlatform &&
                matchesCoupons &&
                matchesSales
            );
        })
        .sort((a, b) => {
            switch (sortBy) {
                case "name":
                    return String(a.name || "").localeCompare(String(b.name || ""));
                case "coupons":
                    return (b.couponCount ?? 0) - (a.couponCount ?? 0);
                case "orders":
                    return statsFor(b).totalOrders - statsFor(a).totalOrders;
                case "sales":
                    return statsFor(b).totalSales - statsFor(a).totalSales;
                case "oldest":
                    return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
                default:
                    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
            }
        });

    const activeFilterCount =
        (statusFilter !== "All" ? 1 : 0) +
        platformFilter.length +
        (onlyWithCoupons ? 1 : 0) +
        (onlyWithSales ? 1 : 0);

    const resetFilters = () => {
        setStatusFilter("All");
        setPlatformFilter([]);
        setOnlyWithCoupons(false);
        setOnlyWithSales(false);
    };

    const togglePlatform = (platform) => {
        setPlatformFilter((prev) =>
            prev.includes(platform)
                ? prev.filter((p) => p !== platform)
                : [...prev, platform]
        );
    };

    // Bottom summary bar: filtered list ke totals
    const summary = filteredInfluencers.reduce(
        (acc, influencer) => {
            const stats = statsFor(influencer);
            acc.active += influencer.status === "Active" ? 1 : 0;
            acc.coupons += influencer.couponCount ?? 0;
            acc.orders += stats.totalOrders;
            acc.sales += stats.totalSales;
            return acc;
        },
        { active: 0, coupons: 0, orders: 0, sales: 0 }
    );

    // ========================================
    // PAGINATION
    // ========================================

    const totalPages = Math.ceil(
        filteredInfluencers.length / itemsPerPage
    );

    const startIndex = (currentPage - 1) * itemsPerPage;

    const paginatedInfluencers = filteredInfluencers.slice(
        startIndex,
        startIndex + itemsPerPage
    );

    // RESET PAGE WHEN SEARCH / FILTERS / SORT CHANGE
    useEffect(() => {
        setCurrentPage(1);
    }, [search, statusFilter, platformFilter, onlyWithCoupons, onlyWithSales, sortBy]);

    // KEEP CURRENT PAGE VALID
    useEffect(() => {
        if (totalPages > 0 && currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    // ========================================
    // INFLUENCER DETAILS VIEW
    // ========================================

    if (selectedInfluencer) {
        return (
            <InfluencerDetails
                influencer={selectedInfluencer}
                onBack={() => setSelectedInfluencer(null)}
            />
        );
    }

    // ========================================
    // ADD / EDIT INFLUENCER PAGE
    // ========================================

    if (showModal) {
        return (
            <div className="influencer-page">

                {/* HEADER */}
                <div className="influencer-header">
                    <div>
                        <button
                            type="button"
                            className="influencer-back-btn"
                            onClick={closeForm}
                            disabled={submitting}
                        >
                            ← Back to influencers
                        </button>
                        <h2>{editingId ? "Edit Influencer" : "Add Influencer"}</h2>
                    </div>
                </div>

                <div className="influencer-card influencer-form-card">
                    <form onSubmit={handleSubmit} noValidate className="influencer-form-grid">

                        {/* PROFILE PHOTO */}
                        <div className="influencer-form-group inf-avatar-field">
                            <label htmlFor="influencer-avatar-input">Profile photo</label>

                            <div className="inf-avatar-upload">
                                <div className="inf-avatar-preview">
                                    {isSafeAvatar(formData.avatar) ? (
                                        <img src={formData.avatar} alt="Profile preview" />
                                    ) : (
                                        <span>{formData.name.trim() ? initialsOf(formData.name) : "+"}</span>
                                    )}
                                </div>

                                <div className="inf-avatar-upload-body">
                                    <div className="inf-avatar-upload-actions">
                                        <label
                                            htmlFor="influencer-avatar-input"
                                            className={`inf-btn-outline inf-upload-btn${avatarProcessing || submitting ? " is-disabled" : ""}`}
                                        >
                                            {avatarProcessing
                                                ? "Processing..."
                                                : formData.avatar
                                                    ? "Change photo"
                                                    : "Upload photo"}
                                        </label>
                                        <input
                                            id="influencer-avatar-input"
                                            type="file"
                                            accept={AVATAR_ACCEPT}
                                            className="visually-hidden-input"
                                            onChange={handleAvatarChange}
                                            disabled={avatarProcessing || submitting}
                                        />
                                        {formData.avatar && (
                                            <button
                                                type="button"
                                                className="inf-btn-outline danger"
                                                onClick={removeAvatar}
                                                disabled={avatarProcessing || submitting}
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>
                                    <small className="inf-avatar-hint">
                                        JPG, PNG or WebP, up to 5 MB. It is cropped to a square and shown as the influencer's display picture.
                                    </small>
                                    {errors.avatar && <span className="field-error">{errors.avatar}</span>}
                                </div>
                            </div>
                        </div>

                        {/* NAME */}
                        <div className="influencer-form-group">

                            <label>Influencer Name</label>

                            <input
                                type="text"
                                name="name"
                                placeholder="Enter influencer name"
                                value={formData.name}
                                onChange={handleChange}
                                required
                            />

                            {errors.name && (
                                <span className="field-error">
                                    {errors.name}
                                </span>
                            )}

                        </div>

                        {/* EMAIL */}
                        <div className="influencer-form-group">

                            <label>Email Address</label>

                            <input
                                type="email"
                                name="email"
                                placeholder="Enter email address"
                                value={formData.email}
                                onChange={handleChange}
                                required
                            />

                            {errors.email && (
                                <span className="field-error">
                                    {errors.email}
                                </span>
                            )}

                        </div>

                        {/* CONTACT NUMBER */}
                        <div className="influencer-form-group">

                            <label>Contact Number</label>

                            <input
                                type="tel"
                                name="contactNumber"
                                placeholder="Enter contact number"
                                value={formData.contactNumber}
                                onChange={handleChange}
                                required
                            />

                            {errors.contactNumber && (
                                <span className="field-error">
                                    {errors.contactNumber}
                                </span>
                            )}

                        </div>

                        {/* SOCIAL PROFILE */}
                        <div className="influencer-form-group">
                            <label>Social platform</label>
                            <select name="platform" value={formData.platform} onChange={handleChange}>
                                <option value="">Select platform</option>
                                {["Instagram", "YouTube", "Facebook", "X / Twitter", "Snapchat", "Moj / Josh", "Blog", "Other"].map((p) => (
                                    <option key={p} value={p}>{p}</option>
                                ))}
                            </select>
                        </div>

                        <div className="influencer-form-group">
                            <label>Handle</label>
                            <input type="text" name="handle" placeholder="@username" value={formData.handle} onChange={handleChange} />
                            {errors.handle && <span className="field-error">{errors.handle}</span>}
                        </div>

                        <div className="influencer-form-group">
                            <label>Profile URL</label>
                            <input type="url" name="profileUrl" placeholder="https://instagram.com/username" value={formData.profileUrl} onChange={handleChange} />
                            {errors.profileUrl && <span className="field-error">{errors.profileUrl}</span>}
                        </div>

                        <div className="influencer-form-group">
                            <label>Internal notes</label>
                            <textarea name="notes" rows={3} placeholder="Only visible to your team" value={formData.notes} onChange={handleChange} />
                            {errors.notes && <span className="field-error">{errors.notes}</span>}
                        </div>

                        {/* STATUS */}
                        {editingId && (
                            <div className="influencer-form-group">

                                <label>Status</label>

                                <select
                                    name="status"
                                    value={formData.status}
                                    onChange={handleChange}
                                >
                                    <option value="Active">Active</option>
                                    <option value="Inactive">Inactive</option>
                                </select>

                            </div>
                        )}

                        {/* FORM ACTIONS */}
                        <div className="influencer-modal-actions influencer-form-actions">

                            <button
                                type="button"
                                className="cancel-btn"
                                onClick={closeForm}
                                disabled={submitting}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="save-btn"
                                disabled={submitting || avatarProcessing}
                            >
                                {submitting
                                    ? "Saving..."
                                    : editingId
                                        ? "Update Influencer"
                                        : "Save Influencer"}
                            </button>

                        </div>

                    </form>
                </div>

            </div>
        );
    }

    return (
        <div className="influencer-page">

            {/* HEADER */}
            <div className="influencer-header">
                <div>
                    <h2>Influencers</h2>
                    <p className="influencer-subtitle">
                        Search, filter and manage your creators, their coupons and sales.
                    </p>
                </div>

                <div className="influencer-header-actions">

                    <button
                        type="button"
                        className="import-influencer-btn"
                        onClick={() => setShowImport(true)}
                    >
                        Import CSV / Excel
                    </button>

                    <button
                        type="button"
                        className="add-influencer-btn"
                        onClick={handleAdd}
                    >
                        + Add Influencer
                    </button>

                </div>
            </div>

            {/* SEARCH BAR */}
            <div className="inf-searchbar">
                <span className="inf-searchbar-icon" aria-hidden="true">⌕</span>
                <input
                    type="text"
                    placeholder="Search by name, email, contact, handle, platform or notes..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                    <button
                        type="button"
                        className="inf-searchbar-clear"
                        onClick={() => setSearch("")}
                        aria-label="Clear search"
                    >
                        ×
                    </button>
                )}
            </div>

            <div className="inf-layout inf-layout-single">

                {/* RESULTS */}
                <section className="inf-results">

                    <div className="inf-results-head">
                        <span>
                            Found <strong>{formatCount(filteredInfluencers.length)}</strong>{" "}
                            {filteredInfluencers.length === 1 ? "influencer" : "influencers"}
                        </span>

                        <div className="inf-head-controls">
                            <div className="inf-filter-dropdown" ref={filterMenuRef}>
                                Filter
                                <button
                                    type="button"
                                    className={`inf-filter-trigger${activeFilterCount > 0 ? " has-filters" : ""}`}
                                    aria-haspopup="dialog"
                                    aria-expanded={showFilters}
                                    onClick={() => setShowFilters((v) => !v)}
                                >
                                    <span>{activeFilterCount > 0 ? `${activeFilterCount} applied` : "All influencers"}</span>
                                    <ChevronDown size={16} aria-hidden="true" />
                                </button>

                                {showFilters && (
                                <div className="inf-filter-menu" role="dialog" aria-label="Filters">
                                    <div className="inf-filters-head">
                                        <span>Filters</span>
                                        {activeFilterCount > 0 && (
                                            <button type="button" className="inf-link-btn" onClick={resetFilters}>
                                                Reset
                                            </button>
                                        )}
                                    </div>

                                    <div className="inf-filter-group">
                                        <div className="inf-filter-label">Status</div>
                                        <div className="inf-segment">
                                            {["All", "Active", "Inactive"].map((value) => (
                                                <button
                                                    type="button"
                                                    key={value}
                                                    className={statusFilter === value ? "active" : ""}
                                                    onClick={() => setStatusFilter(value)}
                                                >
                                                    {value}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="inf-filter-group">
                                        <div className="inf-filter-label">Platform</div>
                                        {platformOptions.length === 0 ? (
                                            <div className="inf-filter-empty">No platforms added yet</div>
                                        ) : (
                                            platformOptions.map((platform) => (
                                                <label key={platform} className="inf-check">
                                                    <input
                                                        type="checkbox"
                                                        checked={platformFilter.includes(platform)}
                                                        onChange={() => togglePlatform(platform)}
                                                    />
                                                    <span>{platform}</span>
                                                </label>
                                            ))
                                        )}
                                    </div>

                                    <div className="inf-filter-group">
                                        <div className="inf-filter-label">Performance</div>

                                        <label className="inf-switch">
                                            <input
                                                type="checkbox"
                                                checked={onlyWithCoupons}
                                                onChange={(e) => setOnlyWithCoupons(e.target.checked)}
                                            />
                                            <span className="inf-switch-track" />
                                            <span>Has coupons</span>
                                        </label>

                                        <label className="inf-switch">
                                            <input
                                                type="checkbox"
                                                checked={onlyWithSales}
                                                onChange={(e) => setOnlyWithSales(e.target.checked)}
                                            />
                                            <span className="inf-switch-track" />
                                            <span>Has orders</span>
                                        </label>
                                    </div>
                                </div>
                                )}
                            </div>

                            <div className="inf-sort">
                            Sort by
                            <SearchSelect value={sortBy} onChange={setSortBy} ariaLabel="Sort by" searchPlaceholder="Search sort…"
                                options={[
                                    { value: "newest", label: "Newest" },
                                    { value: "oldest", label: "Oldest" },
                                    { value: "name", label: "Name (A–Z)" },
                                    { value: "coupons", label: "Most coupons" },
                                    { value: "orders", label: "Most orders" },
                                    { value: "sales", label: "Highest sales" },
                                ]} />
                            </div>
                        </div>
                    </div>

                    {loading ? (
                        <div className="inf-empty">Loading influencers...</div>
                    ) : filteredInfluencers.length === 0 ? (
                        <div className="inf-empty">
                            No influencers found.
                            {(activeFilterCount > 0 || search) && (
                                <button
                                    type="button"
                                    className="inf-link-btn"
                                    onClick={() => {
                                        resetFilters();
                                        setSearch("");
                                    }}
                                >
                                    Clear search and filters
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="inf-card-list">
                            {paginatedInfluencers.map((influencer) => {
                                const stats = statsFor(influencer);
                                const [avatarBg, avatarFg] = avatarColors(influencer.name);
                                const profileUrl = safeProfileUrl(influencer.profileUrl);
                                const isActive = influencer.status === "Active";

                                return (
                                    <article className="inf-card" key={influencer._id}>

                                        <div className="inf-card-top">

                                            <div
                                                className="inf-avatar"
                                                style={{ background: avatarBg, color: avatarFg }}
                                            >
                                                {isSafeAvatar(influencer.avatar) ? (
                                                    <img src={influencer.avatar} alt="" className="inf-avatar-img" />
                                                ) : (
                                                    initialsOf(influencer.name)
                                                )}
                                                <span
                                                    className={`inf-avatar-dot ${isActive ? "active" : "inactive"}`}
                                                    title={influencer.status}
                                                />
                                            </div>

                                            <div className="inf-identity">
                                                <button
                                                    type="button"
                                                    className="inf-name"
                                                    onClick={() => navigate(`/influencer/${influencer._id}`)}
                                                    title="Open profile: campaigns, codes and performance"
                                                >
                                                    {influencer.name}
                                                </button>

                                                <div className="inf-meta">
                                                    {influencer.handle && <span>{influencer.handle}</span>}
                                                    {influencer.email && <span>{influencer.email}</span>}
                                                    {influencer.contactNumber && <span>{influencer.contactNumber}</span>}
                                                </div>

                                                <div className="inf-tags">
                                                    {influencer.platform && (
                                                        <span className="inf-tag">{influencer.platform}</span>
                                                    )}
                                                    <span className={`influencer-status ${isActive ? "active" : "inactive"}`}>
                                                        {influencer.status}
                                                    </span>
                                                    {profileUrl && (
                                                        <a
                                                            className="inf-tag inf-tag-link"
                                                            href={profileUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                        >
                                                            Profile ↗
                                                        </a>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="inf-card-actions">
                                                <button
                                                    type="button"
                                                    className="inf-btn-outline"
                                                    onClick={() => handleEdit(influencer)}
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    className={isActive ? "inf-btn-outline danger" : "inf-btn-outline success"}
                                                    onClick={() => handleStatusChange(influencer)}
                                                >
                                                    {isActive ? "Deactivate" : "Activate"}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="inf-btn-primary"
                                                    onClick={() => navigate(`/influencer/${influencer._id}`)}
                                                >
                                                    View profile
                                                </button>
                                            </div>

                                        </div>

                                        <div className="inf-stats">
                                            <button
                                                type="button"
                                                className="inf-stat inf-stat-link"
                                                onClick={() => setSelectedInfluencer(influencer)}
                                                title="View coupons"
                                            >
                                                <strong>{formatCount(influencer.couponCount ?? 0)}</strong>
                                                <span>Coupons</span>
                                            </button>
                                            <div className="inf-stat">
                                                <strong>{formatCount(stats.totalOrders)}</strong>
                                                <span>Orders</span>
                                            </div>
                                            <div className="inf-stat">
                                                <strong>{formatCount(stats.paidOrders)}</strong>
                                                <span>Paid orders</span>
                                            </div>
                                            <div className="inf-stat">
                                                <strong>{formatINR(stats.totalSales)}</strong>
                                                <span>Total sales</span>
                                            </div>
                                            <div className="inf-stat">
                                                <strong>
                                                    {stats.totalOrders > 0
                                                        ? formatINR(stats.totalSales / stats.totalOrders)
                                                        : "—"}
                                                </strong>
                                                <span>Avg. order value</span>
                                            </div>
                                            <div className="inf-stat">
                                                <strong>
                                                    {influencer.createdAt
                                                        ? new Date(influencer.createdAt).toLocaleDateString("en-IN", {
                                                            day: "numeric",
                                                            month: "short",
                                                            year: "numeric",
                                                        })
                                                        : "—"}
                                                </strong>
                                                <span>Added on</span>
                                            </div>
                                        </div>

                                    </article>
                                );
                            })}
                        </div>
                    )}

                    {/* PAGINATION */}
                    {!loading && filteredInfluencers.length > 0 && (
                        <div className="influencer-pagination">

                            <div className="pagination-info">
                                Showing {startIndex + 1} to{" "}
                                {Math.min(startIndex + itemsPerPage, filteredInfluencers.length)}{" "}
                                of {filteredInfluencers.length} influencers
                            </div>

                            <div className="pagination-controls">

                                <select
                                    value={itemsPerPage}
                                    onChange={(e) => {
                                        setItemsPerPage(Number(e.target.value));
                                        setCurrentPage(1);
                                    }}
                                    className="pagination-limit"
                                >
                                    <option value={10}>10</option>
                                    <option value={25}>25</option>
                                    <option value={50}>50</option>
                                </select>

                                <button
                                    type="button"
                                    className="pagination-btn"
                                    onClick={() => setCurrentPage((prev) => prev - 1)}
                                    disabled={currentPage === 1}
                                >
                                    Previous
                                </button>

                                {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                                    <button
                                        type="button"
                                        key={page}
                                        className={`pagination-btn ${currentPage === page ? "active" : ""}`}
                                        onClick={() => setCurrentPage(page)}
                                    >
                                        {page}
                                    </button>
                                ))}

                                <button
                                    type="button"
                                    className="pagination-btn"
                                    onClick={() => setCurrentPage((prev) => prev + 1)}
                                    disabled={currentPage === totalPages || totalPages === 0}
                                >
                                    Next
                                </button>

                            </div>
                        </div>
                    )}

                    {/* SUMMARY BAR */}
                    {!loading && filteredInfluencers.length > 0 && (
                        <div className="inf-summary">
                            <div><strong>{formatCount(filteredInfluencers.length)}</strong><span>Influencers</span></div>
                            <div><strong>{formatCount(summary.active)}</strong><span>Active</span></div>
                            <div><strong>{formatCount(summary.coupons)}</strong><span>Coupons</span></div>
                            <div><strong>{formatCount(summary.orders)}</strong><span>Orders</span></div>
                            <div><strong>{formatINR(summary.sales)}</strong><span>Total sales</span></div>
                        </div>
                    )}

                </section>
            </div>

            {/* IMPORT CSV / EXCEL MODAL */}
            {showImport && (
                <ImportInfluencersModal
                    existingInfluencers={influencers}
                    onClose={() => setShowImport(false)}
                    onImported={fetchInfluencers}
                />
            )}

        </div>
    );
}
