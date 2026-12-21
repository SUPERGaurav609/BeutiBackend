import { Router } from 'express'
import {
  changeAdminPassword,
  getAdminProfile,
  loginAdmin,
  registerAdmin,
  updateAdminProfile,
} from '../controllers/adminAuthController.js'
import { adminOnly, protect } from '../middlewares/authMiddleware.js'
import { uploadAvatar } from '../middlewares/uploadMiddleware.js'

const router = Router()

router.post('/register', registerAdmin)
router.post('/login', loginAdmin)

router.get('/profile', protect, adminOnly, getAdminProfile)
router.put('/profile', protect, adminOnly, uploadAvatar, updateAdminProfile)
router.put('/change-password', protect, adminOnly, changeAdminPassword)

export default router
