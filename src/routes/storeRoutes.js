import { Router } from 'express'
import {
  getPublicCategories,
  getPublicProductById,
  getPublicProducts,
} from '../controllers/catalogController.js'
import { getPublicCoupons, getPublicOffers, validatePublicCoupon } from '../controllers/marketingController.js'
import { getNotificationBanner } from '../controllers/notificationController.js'
import { submitContactEnquiry, trackPublicOrder } from '../controllers/operationsController.js'

const router = Router()

router.get('/categories', getPublicCategories)
router.get('/products', getPublicProducts)
router.get('/products/:id', getPublicProductById)
router.get('/offers', getPublicOffers)
router.get('/coupons', getPublicCoupons)
router.post('/coupons/validate', validatePublicCoupon)
router.get('/orders/track', trackPublicOrder)
router.post('/enquiries', submitContactEnquiry)
router.get('/notifications/:id/banner', getNotificationBanner)

export default router
