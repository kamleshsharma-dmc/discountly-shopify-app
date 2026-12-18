
import mongoose from "mongoose";

const influencerDiscountAssignmentSchema = new mongoose.Schema(
    {
        influencerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Influencer",
            required: true,
        },

        shopifyDiscountId: {
            type: String,
            required: true,
        },

        discountCode: {
            type: String,
            required: true,
            uppercase: true,
            trim: true,
        },
    },
    {
        timestamps: true,
    }
);

// One Shopify discount can be assigned to only one influencer
influencerDiscountAssignmentSchema.index({
    influencerId: 1,
    shopifyDiscountId: 1,
});

export default mongoose.model(
    "InfluencerDiscountAssignment",
    influencerDiscountAssignmentSchema
);
