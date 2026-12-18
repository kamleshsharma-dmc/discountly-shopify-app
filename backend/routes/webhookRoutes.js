import express from 'express'
import WebhookEvent from '../models/WebhookEvent.js'

const router = express.Router()

// Receive Webhook
router.post('/receive', async (req, res) => {
  try {

    const { event, data, createdAt } = req.body

    if (!event || !data) {
      return res.status(400).json({
        success: false,
        message: 'Invalid webhook payload'
      })
    }

    // Save webhook event
    const webhook = await WebhookEvent.create({
      event,
      data,
      status: 'Received'
    })

    console.log('Webhook Received:', event)

    return res.status(200).json({
      success: true,
      message: 'Webhook received successfully',
      webhook
    })

  } catch (error) {

    return res.status(500).json({
      success: false,
      message: error.message
    })

  }
})

// Get All Webhook Events
router.get('/events', async (req, res) => {
  try {

    const events = await WebhookEvent.find()
      .sort({ createdAt: -1 })

    return res.status(200).json({
      success: true,
      events
    })

  } catch (error) {

    return res.status(500).json({
      success: false,
      message: error.message
    })

  }
})

export default router