
import { useEffect, useState } from "react";

import {
    X,
    Loader2,
    RefreshCw,
} from "lucide-react";

import "../../common.css";

import { fetchDiscountTypesApi } from "../../services/discountApi";

import DiscountTypeSelector from "./DiscountTypeSelector";

export default function CreateDiscount({
    onClose,
    onContinue,
}) {
    const [discountTypes, setDiscountTypes] = useState([]);

    const [selectedType, setSelectedType] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // Fetch Shopify discount types
    const fetchDiscountTypes = async () => {
        try {
            setLoading(true);
            setError("");

            const types = await fetchDiscountTypesApi();

            if (!Array.isArray(types)) {
                throw new Error("Invalid discount types response");
            }

            setDiscountTypes(types);

            // Default selection clear rakho
            setSelectedType("");
            setSelectedCategory("");

        } catch (err) {
            console.error("Fetch Discount Types Error:", err);

            setDiscountTypes([]);
            setSelectedType("");
            setSelectedCategory("");

            setError(err.message || "Something went wrong");

        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchDiscountTypes();
    }, []);

    // Handle discount category selection
    const handleDiscountTypeSelect = (shopifyType, category) => {
        setSelectedType(shopifyType);
        setSelectedCategory(category);
    };

    // Continue to full page
    const handleContinue = () => {
        if (!selectedType || !selectedCategory) return;

        onContinue?.(selectedType, selectedCategory);
    };

    return (
        <div className="discount-type-overlay">

            <div className="discount-type-modal">

                {/* Header */}
                <div className="discount-type-header">

                    <div>
                        <h2>Select discount type</h2>

                        <p>
                            Choose the type of discount you want to create.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="discount-close-btn"
                        onClick={onClose}
                        aria-label="Close"
                    >
                        <X size={20} />
                    </button>

                </div>

                {/* Discount Types */}
                <div className="discount-type-list">

                    {loading && (
                        <div className="discount-loading">
                            <Loader2 size={24} className="spin" />
                            <p>Loading discount types...</p>
                        </div>
                    )}

                    {!loading && error && (
                        <div className="discount-error">
                            <p>{error}</p>

                            <button
                                type="button"
                                onClick={fetchDiscountTypes}
                            >
                                <RefreshCw size={16} />
                                Retry
                            </button>
                        </div>
                    )}

                    {!loading &&
                        !error &&
                        discountTypes.length === 0 && (
                            <div className="discount-empty">
                                No discount types available.
                            </div>
                        )}

                    {!loading &&
                        !error &&
                        discountTypes.length > 0 && (
                            <DiscountTypeSelector
                                discountTypes={discountTypes}
                                selectedType={selectedType}
                                selectedCategory={selectedCategory}
                                onSelect={handleDiscountTypeSelect}
                            />
                        )}

                </div>

                {/* Footer */}
                <div className="discount-type-footer">

                    <button
                        type="button"
                        className="discount-cancel-btn"
                        onClick={onClose}
                    >
                        Cancel
                    </button>

                    <button
                        type="button"
                        className="discount-continue-btn"
                        onClick={handleContinue}
                        disabled={
                            loading ||
                            !!error ||
                            !selectedType ||
                            !selectedCategory
                        }
                    >
                        Continue
                    </button>

                </div>

            </div>

        </div>
    );
}
