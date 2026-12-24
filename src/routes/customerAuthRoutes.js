import { Router } from 'express'
import {
  addCustomerAddress,
  addCustomerWishlist,
  changeCustomerPassword,
  createRazorpayOrder,
  deleteCustomerAddress,
  getCustomerOrders,
  getCustomerProfile,
  loginCustomer,
  placeCustomerOrder,
  registerCustomer,
  removeCustomerWishlist,
  requestCustomerOrderAction,
  sendCustomerOtp,
  setDefaultCustomerAddress,
  updateCustomerAddress,
  updateCustomerProfile,
  verifyCustomerOtp,
} from '../controllers/customerAuthController.js'
import {
  getCustomerNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  registerFcmToken,
  registerWebPushSubscription,
  removeFcmToken,
} from '../controllers/notificationController.js'
import { customerOnly, protect } from '../middlewares/authMiddleware.js'

const router = Router()

router.post('/register', registerCustomer)
router.post('/login', loginCustomer)
router.post('/otp/send', sendCustomerOtp)
router.post('/otp/verify', verifyCustomerOtp)

router.get('/profile', protect, customerOnly, getCustomerProfile)
router.put('/profile', protect, customerOnly, updateCustomerProfile)
router.put('/change-password', protect, customerOnly, changeCustomerPassword)

router.get('/orders', protect, customerOnly, getCustomerOrders)
router.post('/orders', protect, customerOnly, placeCustomerOrder)
router.post('/razorpay/order', protect, customerOnly, createRazorpayOrder)
router.post('/orders/:orderNumber/request', protect, customerOnly, requestCustomerOrderAction)

router.post('/addresses', protect, customerOnly, addCustomerAddress)
router.put('/addresses/:addressId', protect, customerOnly, updateCustomerAddress)
router.delete('/addresses/:addressId', protect, customerOnly, deleteCustomerAddress)
router.put('/addresses/:addressId/default', protect, customerOnly, setDefaultCustomerAddress)

router.post('/wishlist', protect, customerOnly, addCustomerWishlist)
router.delete('/wishlist/:productId', protect, customerOnly, removeCustomerWishlist)

router.get('/notifications', protect, customerOnly, getCustomerNotifications)
router.post('/notifications/token', protect, customerOnly, registerFcmToken)
router.delete('/notifications/token', protect, customerOnly, removeFcmToken)
router.post('/notifications/webpush/subscribe', protect, customerOnly, registerWebPushSubscription)
router.patch('/notifications/read-all', protect, customerOnly, markAllNotificationsRead)
router.patch('/notifications/:id/read', protect, customerOnly, markNotificationRead)

export default router
