import axios from 'axios'

const sendWebhook = async (event, data) => {
  try {

    const payload = {
      event,
      data,
      createdAt: new Date()
    }

    const response = await axios.post(
      process.env.WEBHOOK_RECEIVER_URL,
      payload,
      {
        timeout: 5000
      }
    )

    console.log('Webhook Sent Successfully')
    console.log(response.data)

    return response.data

  } catch (error) {

    console.error(
      'Webhook Failed:',
      error.response?.data || error.message
    )

    return null
  }
}

export default sendWebhook