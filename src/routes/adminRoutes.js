import { Router } from 'express'
import {
  createCategory,
  createProduct,
  createSubCategory,
  deleteCategory,
  deleteProduct,
  deleteSubCategory,
  getCategories,
  getProductById,
  getProducts,
  getSubCategories,
  updateCategory,
  updateProduct,
  updateSubCategory,
} from '../controllers/catalogController.js'
import { getDashboardStats } from '../controllers/dashboardController.js'
import {
  createCoupon,
  createOffer,
  deleteCoupon,
  deleteOffer,
  getCoupons,
  getOffers,
  updateCoupon,
  updateOffer,
} from '../controllers/marketingController.js'
import {
  getComplaints,
  getCustomers,
  getOrders,
  getPayments,
  getRefunds,
  toggleCustomerStatus,
  updateComplaintStatus,
  updateOrderStatus,
  updateRefundStatus,
} from '../controllers/operationsController.js'
import {
  deleteAdminNotification,
  getAdminNotifications,
  sendAdminNotification,
} from '../controllers/notificationController.js'
import { adminOnly, protect } from '../middlewares/authMiddleware.js'
import {
  uploadCategoryImage,
  uploadProductImages,
} from '../middlewares/uploadMiddleware.js'

const router = Router()

router.use(protect, adminOnly)

router.get('/dashboard', getDashboardStats)

router.get('/categories', getCategories)
router.post('/categories', uploadCategoryImage, createCategory)
router.patch('/categories/:id', uploadCategoryImage, updateCategory)
router.delete('/categories/:id', deleteCategory)

router.get('/sub-categories', getSubCategories)
router.post('/sub-categories', createSubCategory)
router.patch('/sub-categories/:id', updateSubCategory)
router.delete('/sub-categories/:id', deleteSubCategory)

router.get('/products', getProducts)
router.get('/products/:id', getProductById)
router.post('/products', uploadProductImages, createProduct)
router.patch('/products/:id', uploadProductImages, updateProduct)
router.delete('/products/:id', deleteProduct)

router.get('/offers', getOffers)
router.post('/offers', createOffer)
router.patch('/offers/:id', updateOffer)
router.delete('/offers/:id', deleteOffer)

router.get('/coupons', getCoupons)
router.post('/coupons', createCoupon)
router.patch('/coupons/:id', updateCoupon)
router.delete('/coupons/:id', deleteCoupon)

router.get('/orders', getOrders)
router.patch('/orders/:id/status', updateOrderStatus)

router.get('/payments', getPayments)

router.get('/users', getCustomers)
router.patch('/users/:id/status', toggleCustomerStatus)

router.get('/complaints', getComplaints)
router.patch('/complaints/:id/status', updateComplaintStatus)

router.get('/refunds', getRefunds)
router.patch('/refunds/:id/status', updateRefundStatus)

router.get('/notifications', getAdminNotifications)
router.post('/notifications/send', uploadCategoryImage, sendAdminNotification)
router.delete('/notifications/:id', deleteAdminNotification)

export default router
