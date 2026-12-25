import app from './app.js'
import { connectDB } from './config/db.js'
import { env } from './config/env.js'
import { seedDefaultAdmin } from './seed/seedAdmin.js'

async function warmupStoreCache(port) {
  const base = `http://127.0.0.1:${port}/api/store`
  await Promise.all([
    fetch(`${base}/categories`).catch(() => {}),
    fetch(`${base}/products`).catch(() => {}),
    fetch(`${base}/products?bestSeller=true`).catch(() => {}),
    fetch(`${base}/offers`).catch(() => {}),
  ])
}

async function startServer() {
  await connectDB()
  await seedDefaultAdmin()
  app.listen(env.PORT, () => {
    console.log(
      `Outline Belle backend running in ${env.NODE_ENV} mode on port ${env.PORT}`
    )
    setTimeout(() => {
      warmupStoreCache(env.PORT).catch(() => {})
    }, 500)
  })
}

startServer()
