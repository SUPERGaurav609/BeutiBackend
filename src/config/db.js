import mongoose from 'mongoose'
import { env } from './env.js'

export async function connectDB() {
  while (true) {
    try {
      const conn = await mongoose.connect(env.MONGO_URI, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 30000,
        connectTimeoutMS: 30000,
        socketTimeoutMS: 60000,
        readPreference: 'secondaryPreferred',
        retryReads: true,
        retryWrites: true,
        autoSelectFamily: false,
      })
      console.log(`MongoDB connected: ${conn.connection.host}`)
      return conn
    } catch (error) {
      console.error(`MongoDB connection error: ${error.message}`)
      console.log('Retrying MongoDB connection in 5 seconds...')
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
  }
}
