import path from 'node:path'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config/env.js'
import { gzipCompression } from './middlewares/compressionMiddleware.js'
import { errorHandler, notFound } from './middlewares/errorMiddleware.js'
import apiRoutes from './routes/index.js'

const app = express()
app.set('trust proxy', 1)
app.disable('x-powered-by')

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
)
app.use(
  cors({
    origin: env.ALLOWED_ORIGINS.length > 0 ? env.ALLOWED_ORIGINS : true,
    credentials: true,
  })
)
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))
app.use(gzipCompression)

if (env.NODE_ENV === 'development') {
  app.use(morgan('dev'))
}

app.use('/uploads', express.static(path.resolve('uploads')))
app.use('/api', apiRoutes)

app.use(notFound)
app.use(errorHandler)

export default app
