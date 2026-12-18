
import mongoose from "mongoose";

const influencerOrderSchema = new mongoose.Schema(
    {
        influencerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Influencer",
            required: true,
            index: true,
        },

        shopifyOrderId: {
            type: String,
            required: true,
        },

        orderNumber: {
            type: String,
            default: "",
        },

        orderDate: {
            type: Date,
            required: true,
        },

        orderValue: {
            type: Number,
            default: 0,
        },

        currency: {
            type: String,
            default: "INR",
        },

        couponCode: {
            type: String,
            required: true,
            uppercase: true,
            trim: true,
            index: true,
        },

        orderStatus: {
            type: String,
            default: "Pending",
        },

        financialStatus: {
            type: String,
            default: "PENDING",
        },

        fulfillmentStatus: {
            type: String,
            default: "UNFULFILLED",
        },
    },
    {
        timestamps: true,
    }
);

// Same order + same influencer + same coupon
// should not create duplicate records.
influencerOrderSchema.index(
    {
        influencerId: 1,
        shopifyOrderId: 1,
        couponCode: 1,
    },
    {
        unique: true,
    }
);

const InfluencerOrder = mongoose.model(
    "InfluencerOrder",
    influencerOrderSchema
);

export default InfluencerOrder;
