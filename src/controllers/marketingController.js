import Coupon from '../models/Coupon.js'
import Offer from '../models/Offer.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { createHttpError } from '../utils/httpError.js'

/* ─── Offers ──────────────────────────────────────────────────────────────── */
export const getOffers = asyncHandler(async (req, res) => {
  const offers = await Offer.find().sort({ createdAt: -1 }).lean()
  return sendSuccess(res, { data: offers })
})

export const createOffer = asyncHandler(async (req, res) => {
  const { title, discount, validTill = 'Jan 31, 2026', status = 'Active' } = req.body
  if (!title?.trim() || !discount?.trim()) {
    throw createHttpError('Offer title and discount are required', 400)
  }
  const offer = await Offer.create({
    title: title.trim(),
    discount: discount.trim(),
    validTill: validTill.trim(),
    status,
  })
  return sendSuccess(res, { statusCode: 201, message: 'Offer created', data: offer })
})

export const updateOffer = asyncHandler(async (req, res) => {
  const updated = await Offer.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  }).lean()
  if (!updated) throw createHttpError('Offer not found', 404)
  return sendSuccess(res, { message: 'Offer updated', data: updated })
})

export const deleteOffer = asyncHandler(async (req, res) => {
  const deleted = await Offer.findByIdAndDelete(req.params.id).lean()
  if (!deleted) throw createHttpError('Offer not found', 404)
  return sendSuccess(res, { message: 'Offer deleted' })
})

/* ─── Coupons ─────────────────────────────────────────────────────────────── */
export const getCoupons = asyncHandler(async (req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 }).lean()
  return sendSuccess(res, { data: coupons })
})

export const createCoupon = asyncHandler(async (req, res) => {
  const { code, discount, usageLimit = 250, status = 'Active' } = req.body
  if (!code?.trim() || !discount?.trim()) {
    throw createHttpError('Coupon code and discount are required', 400)
  }

  const normalizedCode = code.trim().toUpperCase()
  const exists = await Coupon.exists({ code: normalizedCode })
  if (exists) throw createHttpError('Coupon code already exists', 409)

  const coupon = await Coupon.create({
    code: normalizedCode,
    discount: discount.trim(),
    usageLimit: Number(usageLimit) || 250,
    status,
  })
  return sendSuccess(res, { statusCode: 201, message: 'Coupon created', data: coupon })
})

export const updateCoupon = asyncHandler(async (req, res) => {
  const updated = await Coupon.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  }).lean()
  if (!updated) throw createHttpError('Coupon not found', 404)
  return sendSuccess(res, { message: 'Coupon updated', data: updated })
})

export const deleteCoupon = asyncHandler(async (req, res) => {
  const deleted = await Coupon.findByIdAndDelete(req.params.id).lean()
  if (!deleted) throw createHttpError('Coupon not found', 404)
  return sendSuccess(res, { message: 'Coupon deleted' })
})
