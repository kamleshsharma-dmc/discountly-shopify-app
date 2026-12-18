
import { useState } from "react";

import { ArrowLeft } from "lucide-react";

import BasicDiscountForm from "./forms/BasicDiscountForm";
import BxgyDiscountForm from "./forms/BxgyDiscountForm";
import FreeShippingForm from "./forms/FreeShippingForm";
import AppDiscountForm from "./forms/AppDiscountForm";

import "../../common.css";

export default function CreateDiscountPage({
    discountType,
    onBack,
    onSubmit,
    loading = false,
}) {
    const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (payload) => {
    try {
        setSubmitting(true);

        const actualDiscountType = payload.discountType || discountType;

        const response = await onSubmit?.(
            actualDiscountType,
            payload
        );

        return response;
    } finally {
        setSubmitting(false);
    }
};

    const commonProps = {
        discountType,
        onSubmit: handleSubmit,
        onBack,
        loading: loading || submitting,
    };

    const renderForm = () => {
        switch (discountType) {
            case "DiscountCodeBasic":
            case "DiscountAutomaticBasic":
                return <BasicDiscountForm {...commonProps} />;

            case "DiscountCodeBxgy":
            case "DiscountAutomaticBxgy":
                return <BxgyDiscountForm {...commonProps} />;

            case "DiscountCodeFreeShipping":
            case "DiscountAutomaticFreeShipping":
                return <FreeShippingForm {...commonProps} />;

            case "DiscountCodeApp":
            case "DiscountAutomaticApp":
                return <AppDiscountForm {...commonProps} />;

            default:
                return <p>Unsupported discount type.</p>;
        }
    };

    return (
        <div className="page-container">

            <div className="page-header">

                <button
                    type="button"
                    className="button button-secondary"
                     style={{ marginBottom: "20px" }}
                    onClick={onBack}
                >
                    <ArrowLeft size={17} />
                    Back to discount types
                </button>

                <div>
                    {/* <h2>Create Discount</h2>
                    <p>
                        Configure your discount settings below.
                    </p> */}
                </div>

            </div>

            <div className="card">
                {renderForm()}
            </div>

        </div>
    );
}
