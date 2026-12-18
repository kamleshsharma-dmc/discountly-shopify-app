
import mongoose from 'mongoose'

const connectDB = async () => {
  try {
    const mongoURI = process.env.MONGO_URI

    if (!mongoURI) {
      throw new Error('MONGO_URI is missing in .env file')
    }

    await mongoose.connect(mongoURI)

    console.log('MongoDB Connected Successfully')
  } catch (error) {
    console.error('MongoDB Connection Failed:', error.message)
    throw error
  }
}

export default connectDB
