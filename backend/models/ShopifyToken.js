import mongoose from 'mongoose'

const shopifyTokenSchema = new mongoose.Schema(
  {
    shop: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    accessToken: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Number,
      default: null,
    },
    refreshToken: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
)

export default mongoose.model('ShopifyToken', shopifyTokenSchema)