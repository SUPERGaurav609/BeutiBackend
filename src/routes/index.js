import { Router } from 'express'
import adminAuthRoutes from './adminAuthRoutes.js'
import adminRoutes from './adminRoutes.js'
import customerAuthRoutes from './customerAuthRoutes.js'
import healthRoutes from './healthRoutes.js'
import storeRoutes from './storeRoutes.js'

const router = Router()

router.use('/health', healthRoutes)
router.use('/auth', customerAuthRoutes)
router.use('/store', storeRoutes)
router.use('/admin/auth', adminAuthRoutes)
router.use('/admin', adminRoutes)

export default router
