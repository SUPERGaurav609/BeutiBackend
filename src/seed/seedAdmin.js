import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import { connectDB } from '../config/db.js'
import { env } from '../config/env.js'
import User from '../models/User.js'

export async function seedDefaultAdmin() {
  const { name, email, password, phone } = env.ADMIN_SEED

  if (!email || !password) {
    console.warn('Admin seed skipped: ADMIN_EMAIL or ADMIN_PASSWORD not set in .env')
    return null
  }

  const existing = await User.findOne({ email }).select('_id email role').lean()
  if (existing) {
    return { created: false, email: existing.email }
  }

  const admin = await User.create({
    name,
    email,
    password,
    phone,
    role: 'admin',
    isActive: true,
  })

  console.log(`Default admin seeded: ${admin.email}`)
  return { created: true, email: admin.email }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isDirectRun) {
  connectDB()
    .then(() => seedDefaultAdmin())
    .then((result) => {
      if (result) {
        console.log(
          result.created
            ? `Seed complete: created ${result.email}`
            : `Seed skipped: ${result.email} already exists`
        )
      }
      return mongoose.disconnect()
    })
    .catch((err) => {
      console.error('Admin seed failed:', err.message)
      process.exit(1)
    })
}
