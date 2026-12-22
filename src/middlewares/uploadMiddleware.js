import multer from 'multer'
import { createHttpError } from '../utils/httpError.js'

const storage = multer.memoryStorage()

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

export function fileToBase64DataUrl(file) {
  if (!file?.buffer) return ''
  const mime = file.mimetype || 'image/jpeg'
  return `data:${mime};base64,${file.buffer.toString('base64')}`
}

export const uploadProductImages = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    fieldSize: 25 * 1024 * 1024,
    files: 8,
  },
}).array('images', 8)

export const uploadAvatar = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 3 * 1024 * 1024,
    fieldSize: 10 * 1024 * 1024,
    files: 1,
  },
}).single('avatar')

export const uploadCategoryImage = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    fieldSize: 10 * 1024 * 1024,
    files: 1,
  },
}).single('image')
