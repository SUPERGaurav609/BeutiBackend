import { Router } from 'express'
import adminAuthRoutes from './adminAuthRoutes.js'
import adminRoutes from './adminRoutes.js'
import healthRoutes from './healthRoutes.js'

const router = Router()

router.use('/health', healthRoutes)
router.use('/admin/auth', adminAuthRoutes)
router.use('/admin', adminRoutes)

export default router
