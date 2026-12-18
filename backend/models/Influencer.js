
import mongoose from "mongoose";

const influencerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Influencer name is required"],
      trim: true,
    },

    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },

    contactNumber: {
      type: String,
      required: [true, "Contact number is required"],
      trim: true,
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

const Influencer = mongoose.model(
  "Influencer",
  influencerSchema
);

export default Influencer;
