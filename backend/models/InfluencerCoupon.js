import mongoose from "mongoose";

const influencerCouponSchema = new mongoose.Schema(
  {
    influencerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Influencer",
      required: true,
    },

    couponCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },

    campaignName: {
      type: String,
      trim: true,
      default: "",
    },

    discountType: {
      type: String,
      required: true,
    },

    discountValue: {
      type: Number,
      required: true,
    },

    shopifyDiscountId: {
      type: String,
      default: null,
    },

    campaignConfig: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    status: {
      type: String,
      enum: ["Active", "Inactive"],
      default: "Active",
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model(
  "InfluencerCoupon",
  influencerCouponSchema
);