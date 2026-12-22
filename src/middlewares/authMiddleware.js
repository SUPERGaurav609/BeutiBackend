import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import User from '../models/User.js'
import { asyncHandler } from '../utils/asyncHandler.js'

const AUTH_CACHE_TTL_MS = 30 * 1000
const authUserCache = new Map()

export function invalidateAuthCache(userId) {
  if (userId) {
    authUserCache.delete(String(userId))
  } else {
    authUserCache.clear()
  }
}

export const protect = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization || ''
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null

  if (!token) {
    const err = new Error('Unauthorized: authentication token required')
    err.statusCode = 401
    throw err
  }

  let decoded
  try {
    decoded = jwt.verify(token, env.JWT_SECRET)
  } catch {
    const err = new Error('Unauthorized: invalid or expired token')
    err.statusCode = 401
    throw err
  }

  const cacheKey = String(decoded.id)
  const cachedEntry = authUserCache.get(cacheKey)
  let user =
    cachedEntry && Date.now() < cachedEntry.expiresAt ? cachedEntry.user : null

  if (!user) {
    user = await User.findById(decoded.id)
      .select('_id name email phone avatar role isActive passwordChangedAt lastLoginAt createdAt')
      .lean()
    if (user) {
      authUserCache.set(cacheKey, {
        user,
        expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
      })
    }
  }

  if (!user || !user.isActive) {
    const err = new Error('Unauthorized: account is inactive or no longer exists')
    err.statusCode = 401
    throw err
  }

  if (user.passwordChangedAt) {
    const changedTimestamp = Math.floor(
      new Date(user.passwordChangedAt).getTime() / 1000
    )
    if (decoded.iat < changedTimestamp) {
      const err = new Error('Session expired after password change. Please log in again.')
      err.statusCode = 401
      throw err
    }
  }

  req.user = user
  next()
})

export function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') {
    const err = new Error('Forbidden: admin access required')
    err.statusCode = 403
    return next(err)
  }
  return next()
}

export function customerOnly(req, res, next) {
  if (req.user?.role !== 'customer') {
    const err = new Error('Forbidden: customer account required')
    err.statusCode = 403
    return next(err)
  }
  return next()
}
