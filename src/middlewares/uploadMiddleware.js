import fs from 'node:fs'
import path from 'node:path'
import multer from 'multer'
import { createHttpError } from '../utils/httpError.js'

const PRODUCT_UPLOAD_DIR = path.resolve('uploads', 'products')
const AVATAR_UPLOAD_DIR = path.resolve('uploads', 'avatars')
fs.mkdirSync(PRODUCT_UPLOAD_DIR, { recursive: true })
fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true })

const makeStorage = (dir, prefix) =>
  multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, dir)
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg'
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`
      cb(null, `${prefix}-${uniqueSuffix}${ext}`)
    },
  })

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])

const fileFilter = (req, file, cb) => {
  if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
    cb(null, true)
  } else {
    cb(createHttpError('Only JPG, PNG, and WEBP images are allowed', 400))
  }
}

export const uploadProductImages = multer({
  storage: makeStorage(PRODUCT_UPLOAD_DIR, 'product'),
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 8,
  },
}).array('images', 8)

export const uploadAvatar = multer({
  storage: makeStorage(AVATAR_UPLOAD_DIR, 'avatar'),
  fileFilter,
  limits: {
    fileSize: 3 * 1024 * 1024,
    files: 1,
  },
}).single('avatar')
