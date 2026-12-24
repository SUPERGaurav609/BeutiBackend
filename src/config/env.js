import dotenv from 'dotenv'

dotenv.config()

export const env = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGO_URI:
    process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/outline_belle',
  JWT_SECRET: process.env.JWT_SECRET || 'outline_belle_dev_secret',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  ALLOWED_ORIGINS: [
    process.env.CLIENT_URL,
    process.env.ADMIN_URL,
    process.env.ALLOWED_ORIGINS,
    'https://beuti-website.vercel.app',
    'https://beuti-admin-panel.vercel.app',
  ]
    .filter(Boolean)
    .flatMap((v) => v.split(','))
    .map((v) => v.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  ADMIN_SEED: {
    name: process.env.ADMIN_NAME || 'Outline Belle Admin',
    email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || '',
    phone: process.env.ADMIN_PHONE || '',
  },
  RAZORPAY_KEY_ID: (process.env.RAZORPAY_KEY_ID || '').trim(),
  RAZORPAY_KEY_SECRET: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
  FIREBASE_PROJECT_ID: (process.env.FIREBASE_PROJECT_ID || '').trim(),
  FIREBASE_CLIENT_EMAIL: (process.env.FIREBASE_CLIENT_EMAIL || '').trim(),
  FIREBASE_PRIVATE_KEY: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  WEB_PUSH_SUBJECT: (process.env.WEB_PUSH_SUBJECT || 'mailto:support@outlinebelle.com').trim(),
  WEB_PUSH_PUBLIC_KEY: (process.env.WEB_PUSH_PUBLIC_KEY || '').trim(),
  WEB_PUSH_PRIVATE_KEY: (process.env.WEB_PUSH_PRIVATE_KEY || '').trim(),
}
