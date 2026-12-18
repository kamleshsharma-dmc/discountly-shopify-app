
import { useState } from "react";

import CreateDiscountSelector from "./create";
import CreateDiscountPage from "./CreateDiscountPage";

export default function CreateDiscount() {
    const [showSelector, setShowSelector] = useState(true);
    const [selectedType, setSelectedType] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const handleContinue = (type) => {
        setSelectedType(type);
        setShowSelector(false);
    };

    const handleBack = () => {
        setSelectedType("");
        setShowSelector(true);
    };

    // Create Discount API Handler
    const handleSubmit = async (discountType, payload) => {
        try {
            setSubmitting(true);

            console.log("Discount Type:", discountType);
            console.log("Discount Payload:", payload);

            // Yahan existing create discount API call add hogi.

        } catch (error) {
            console.error("Create Discount Error:", error);
            alert(error.message || "Unable to create discount.");
            throw error;
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="create-discount-page">

            {showSelector && (
                <CreateDiscountSelector
                    onClose={() => setShowSelector(false)}
                    onContinue={handleContinue}
                />
            )}

            {!showSelector && selectedType && (
                <div className="create-discount-page-content">

                    <CreateDiscountPage
                        discountType={selectedType}
                        onBack={handleBack}
                        onSubmit={handleSubmit}
                        loading={submitting}
                    />

                </div>
            )}

        </div>
    );
}
