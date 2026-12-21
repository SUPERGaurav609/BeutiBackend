import fs from 'node:fs/promises'
import path from 'node:path'
import User from '../models/User.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { signAuthToken } from '../utils/token.js'

function createHttpError(message, statusCode) {
  const err = new Error(message)
  err.statusCode = statusCode
  return err
}

export const registerAdmin = asyncHandler(async (req, res) => {
  const { name, email, password, phone = '' } = req.body

  if (!name?.trim() || !email?.trim() || !password) {
    throw createHttpError('Name, email, and password are required', 400)
  }

  if (password.length < 6) {
    throw createHttpError('Password must be at least 6 characters', 400)
  }

  const normalizedEmail = email.trim().toLowerCase()
  const existing = await User.exists({ email: normalizedEmail })
  if (existing) {
    throw createHttpError('An account with this email already exists', 409)
  }

  const admin = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    phone: phone.trim(),
    password,
    role: 'admin',
    lastLoginAt: new Date(),
  })

  const token = signAuthToken(admin)

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Admin registered successfully',
    data: {
      admin: admin.toSafeJSON(),
      token,
    },
  })
})

export const loginAdmin = asyncHandler(async (req, res) => {
  const { email, password } = req.body

  if (!email?.trim() || !password) {
    throw createHttpError('Email and password are required', 400)
  }

  const normalizedEmail = email.trim().toLowerCase()
  const admin = await User.findOne({ email: normalizedEmail }).select('+password')

  if (!admin || !(await admin.comparePassword(password))) {
    throw createHttpError('Invalid email or password', 401)
  }

  if (admin.role !== 'admin') {
    throw createHttpError('Access denied: admin privileges required', 403)
  }

  if (!admin.isActive) {
    throw createHttpError('Your admin account is currently disabled', 403)
  }

  admin.lastLoginAt = new Date()
  await User.updateOne(
    { _id: admin._id },
    { $set: { lastLoginAt: admin.lastLoginAt } }
  )

  const token = signAuthToken(admin)

  return sendSuccess(res, {
    message: 'Login successful',
    data: {
      admin: admin.toSafeJSON(),
      token,
    },
  })
})

export const getAdminProfile = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    message: 'Profile fetched successfully',
    data: {
      admin: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        phone: req.user.phone || '',
        avatar: req.user.avatar || '',
        role: req.user.role,
        isActive: req.user.isActive,
        lastLoginAt: req.user.lastLoginAt,
        createdAt: req.user.createdAt,
      },
    },
  })
})

export const updateAdminProfile = asyncHandler(async (req, res) => {
  const { name, email, phone } = req.body

  if (!name?.trim() || !email?.trim()) {
    throw createHttpError('Name and email are required', 400)
  }

  const normalizedEmail = email.trim().toLowerCase()

  if (normalizedEmail !== req.user.email) {
    const emailTaken = await User.exists({
      email: normalizedEmail,
      _id: { $ne: req.user._id },
    })
    if (emailTaken) {
      throw createHttpError('Email is already in use by another account', 409)
    }
  }

  const updates = {
    name: name.trim(),
    email: normalizedEmail,
    phone: (phone ?? '').trim(),
  }

  if (req.file) {
    updates.avatar = `/uploads/avatars/${req.file.filename}`
    if (req.user.avatar) {
      const oldRel = req.user.avatar.replace(/^\/+/, '')
      await fs.unlink(path.resolve(oldRel)).catch(() => {})
    }
  }

  const updatedAdmin = await User.findByIdAndUpdate(
    req.user._id,
    { $set: updates },
    { new: true, runValidators: true }
  )

  return sendSuccess(res, {
    message: 'Profile updated successfully',
    data: {
      admin: updatedAdmin.toSafeJSON(),
    },
  })
})

export const changeAdminPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body

  if (!currentPassword || !newPassword) {
    throw createHttpError('Current password and new password are required', 400)
  }

  if (newPassword.length < 6) {
    throw createHttpError('New password must be at least 6 characters', 400)
  }

  if (currentPassword === newPassword) {
    throw createHttpError('New password must be different from current password', 400)
  }

  const admin = await User.findById(req.user._id).select('+password')
  if (!admin || !(await admin.comparePassword(currentPassword))) {
    throw createHttpError('Current password is incorrect', 401)
  }

  admin.password = newPassword
  await admin.save()

  const token = signAuthToken(admin)

  return sendSuccess(res, {
    message: 'Password updated successfully',
    data: {
      token,
    },
  })
})
