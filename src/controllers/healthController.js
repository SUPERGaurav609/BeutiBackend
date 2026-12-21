import mongoose from 'mongoose'
import { sendSuccess } from '../utils/apiResponse.js'

export function getHealth(req, res) {
  const dbStateMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  }

  return sendSuccess(res, {
    message: 'Outline Belle API is running',
    data: {
      status: 'ok',
      database: dbStateMap[mongoose.connection.readyState] || 'unknown',
      uptimeSeconds: Math.floor(process.uptime()),
    },
  })
}
