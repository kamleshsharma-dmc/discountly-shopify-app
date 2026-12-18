
import {
    Tag,
    Gift,
    ShoppingCart,
    Truck,
    ChevronRight,
    Check,
} from "lucide-react";

// Shopify discount categories
const DISCOUNT_CATEGORIES = [
    {
        key: "products",
        title: "Amount off products",
        description: "Discount specific products or collections of products",
        icon: Tag,
        graphqlType: "Basic",
    },
    {
        key: "bxgy",
        title: "Buy X get Y",
        description: "Discount specific products or collections of products",
        icon: Gift,
        graphqlType: "Bxgy",
    },
    {
        key: "order",
        title: "Amount off order",
        description: "Discount the total order amount",
        icon: ShoppingCart,
        graphqlType: "Basic",
    },
    {
        key: "freeShipping",
        title: "Free shipping",
        description: "Offer free shipping on an order",
        icon: Truck,
        graphqlType: "FreeShipping",
    },
];

// Find matching Shopify GraphQL type
function getDiscountType(discountTypes, graphqlType) {
    const matchingTypes = discountTypes.filter((type) =>
        type.shopifyType?.includes(graphqlType)
    );

    return (
        matchingTypes.find((type) =>
            type.shopifyType?.includes("Code")
        ) ||
        matchingTypes.find((type) =>
            type.shopifyType?.includes("Automatic")
        ) ||
        null
    );
}

export default function DiscountTypeSelector({
    discountTypes = [],
    selectedType,
    selectedCategory,
    onSelect,
}) {
    return (
        <>
            {DISCOUNT_CATEGORIES.map((category) => {
                const Icon = category.icon;

                const type = getDiscountType(
                    discountTypes,
                    category.graphqlType
                );

                if (!type) return null;

                const isSelected =
                    selectedCategory === category.key;

                return (
                    <div
                        key={category.key}
                        className={`discount-type-card ${
                            isSelected ? "selected" : ""
                        }`}
                        onClick={() =>
                            onSelect?.(
                                type.shopifyType,
                                category.key
                            )
                        }
                        role="button"
                        tabIndex={0}
                        onKeyDown={(event) => {
                            if (
                                event.key === "Enter" ||
                                event.key === " "
                            ) {
                                event.preventDefault();

                                onSelect?.(
                                    type.shopifyType,
                                    category.key
                                );
                            }
                        }}
                    >
                        <div className="discount-type-icon">
                            <Icon size={22} />
                        </div>

                        <div className="discount-type-info">
                            <h3>{category.title}</h3>

                            <p>{category.description}</p>
                        </div>

                        <div className="discount-type-check">
                            {isSelected && <Check size={18} />}
                        </div>

                        <ChevronRight
                            className="discount-type-arrow"
                            size={18}
                        />
                    </div>
                );
            })}
        </>
    );
}
