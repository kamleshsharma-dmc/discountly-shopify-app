import mongoose from 'mongoose'

const webhookEventSchema = new mongoose.Schema(
  {
    event: {
      type: String,
      required: true
    },

    data: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },

    status: {
      type: String,
      default: 'Received'
    }
  },
  {
    timestamps: true
  }
)

const WebhookEvent = mongoose.model(
  'WebhookEvent',
  webhookEventSchema
)

export default WebhookEvent