
import { useState } from "react";
import { Tag, Zap, Info } from "lucide-react";
import "./forms.css";

export default function FreeShippingForm({
    discountType,
    onSubmit,
    onBack,
    loading = false,
}) {
    const isCodeDiscount = discountType === "DiscountCodeFreeShipping";

    const [formData, setFormData] = useState({
        title: "",
        code: "",
        destination: "all",
        minimumRequirement: "none",
        minimumAmount: "",
        minimumQuantity: "",
        customerEligibility: "all",
        usageLimit: "",
        oncePerCustomer: false,
        startsAt: new Date().toISOString().slice(0, 16),
        endsAt: "",
        combinesWithProductDiscounts: false,
        combinesWithOrderDiscounts: false,
        combinesWithShippingDiscounts: false,
    });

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

        if (
            formData.minimumRequirement === "amount" &&
            (!formData.minimumAmount ||
                Number(formData.minimumAmount) <= 0)
        ) {
            alert("Please enter a valid minimum purchase amount.");
            return;
        }

        if (
            formData.minimumRequirement === "quantity" &&
            (!formData.minimumQuantity ||
                Number(formData.minimumQuantity) < 1)
        ) {
            alert("Please enter a valid minimum quantity.");
            return;
        }

        if (formData.endsAt && formData.endsAt <= formData.startsAt) {
            alert("End date must be after start date.");
            return;
        }

        const payload = {
            discountType,
            title: formData.title.trim(),

            ...(isCodeDiscount && {
                code: formData.code.trim().toUpperCase(),
                usageLimit: formData.usageLimit
                    ? Number(formData.usageLimit)
                    : null,
                appliesOncePerCustomer: formData.oncePerCustomer,
            }),

            destination: formData.destination,

            minimumRequirement:
                formData.minimumRequirement === "amount"
                    ? {
                          subtotal: {
                              greaterThanOrEqualToSubtotal:
                                  Number(formData.minimumAmount),
                          },
                      }
                    : formData.minimumRequirement === "quantity"
                      ? {
                            quantity: {
                                greaterThanOrEqualToQuantity: Number(
                                    formData.minimumQuantity
                                ),
                            },
                        }
                      : null,

            customerEligibility: formData.customerEligibility,

            startsAt: new Date(formData.startsAt).toISOString(),

            endsAt: formData.endsAt
                ? new Date(formData.endsAt).toISOString()
                : null,

            combinesWith: {
                productDiscounts:
                    formData.combinesWithProductDiscounts,
                orderDiscounts:
                    formData.combinesWithOrderDiscounts,
                shippingDiscounts:
                    formData.combinesWithShippingDiscounts,
            },
        };

        onSubmit?.(payload);
    };

    return (
        <form className="create-discount-form" onSubmit={handleSubmit}>
            {/* Header */}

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
                            ? "Free Shipping Discount Code"
                            : "Automatic Free Shipping"}
                    </h3>

                    <p>
                        Offer free shipping to eligible customers.
                    </p>
                </div>
            </div>

            {/* Information */}

            <div className="discount-form-notice">
                <Info size={18} />
                <p>
                    Customers can receive free shipping on eligible
                    orders based on your selected conditions.
                </p>
            </div>

            {/* Title */}

            <div className="discount-form-group">
                <label>Discount Title *</label>

                <input
                    type="text"
                    name="title"
                    placeholder="e.g. Free Shipping Offer"
                    value={formData.title}
                    onChange={handleChange}
                    required
                />
            </div>

            {/* Discount Code */}

            {isCodeDiscount && (
                <div className="discount-form-group">
                    <label>Discount Code *</label>

                    <input
                        type="text"
                        name="code"
                        placeholder="e.g. FREESHIPPING"
                        value={formData.code}
                        onChange={handleChange}
                        required
                    />
                </div>
            )}

            {/* Shipping Destination */}

            <div className="discount-form-group">
                <label>Shipping Destination</label>

                <select
                    name="destination"
                    value={formData.destination}
                    onChange={handleChange}
                >
                    <option value="all">All Shipping Destinations</option>
                    <option value="domestic">Domestic Only</option>
                    <option value="international">
                        International Only
                    </option>
                </select>
            </div>

            {/* Minimum Requirement */}

            <div className="discount-form-group">
                <label>Minimum Purchase Requirement</label>

                <select
                    name="minimumRequirement"
                    value={formData.minimumRequirement}
                    onChange={handleChange}
                >
                    <option value="none">No Minimum Requirement</option>
                    <option value="amount">Minimum Purchase Amount</option>
                    <option value="quantity">Minimum Quantity of Items</option>
                </select>
            </div>

            {formData.minimumRequirement === "amount" && (
                <div className="discount-form-group">
                    <label>Minimum Purchase Amount *</label>

                    <input
                        type="number"
                        name="minimumAmount"
                        placeholder="500"
                        min="0.01"
                        step="0.01"
                        value={formData.minimumAmount}
                        onChange={handleChange}
                        required
                    />
                </div>
            )}

            {formData.minimumRequirement === "quantity" && (
                <div className="discount-form-group">
                    <label>Minimum Quantity *</label>

                    <input
                        type="number"
                        name="minimumQuantity"
                        placeholder="2"
                        min="1"
                        value={formData.minimumQuantity}
                        onChange={handleChange}
                        required
                    />
                </div>
            )}

            {/* Customer Eligibility */}

            <div className="discount-form-group">
                <label>Customer Eligibility</label>

                <select
                    name="customerEligibility"
                    value={formData.customerEligibility}
                    onChange={handleChange}
                >
                    <option value="all">All Customers</option>
                    <option value="specific">Specific Customers</option>
                    <option value="segments">
                        Specific Customer Segments
                    </option>
                </select>
            </div>

            {/* Usage Limit */}

            {isCodeDiscount && (
                <>
                    <div className="discount-form-group">
                        <label>Total Usage Limit</label>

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
                </>
            )}

            {/* Date Range */}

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
                        min={formData.startsAt}
                        onChange={handleChange}
                    />
                </div>
            </div>

            {/* Combinations */}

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

            {/* Footer */}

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
