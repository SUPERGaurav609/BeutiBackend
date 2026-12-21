import app from './app.js'
import { connectDB } from './config/db.js'
import { env } from './config/env.js'
import { seedDefaultAdmin } from './seed/seedAdmin.js'

async function startServer() {
  await connectDB()
  await seedDefaultAdmin()
  app.listen(env.PORT, () => {
    console.log(
      `Outline Belle backend running in ${env.NODE_ENV} mode on port ${env.PORT}`
    )
  })
}

startServer()
