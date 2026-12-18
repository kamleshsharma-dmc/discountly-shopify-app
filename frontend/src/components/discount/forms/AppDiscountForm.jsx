
import { useState } from "react";
import { Tag, Zap, Info ,ShoppingCart} from "lucide-react";
// import "./AppDiscountForm.css";

export default function AppDiscountForm({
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
                        <ShoppingCart size={22} />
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
                <label>Discount Title kamlesh*</label>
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
