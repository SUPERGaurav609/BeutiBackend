import Coupon from '../models/Coupon.js'
import Offer from '../models/Offer.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { validateCouponCode } from '../utils/couponHelper.js'
import { createHttpError } from '../utils/httpError.js'
import { notifyAllCustomers } from '../utils/notificationService.js'
import { getCachedStoreData, invalidateStoreCache, setCachedStoreData } from '../utils/storeCache.js'

/* ─── Offers ──────────────────────────────────────────────────────────────── */
export const getPublicOffers = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  const cached = getCachedStoreData('store:offers')
  if (cached) {
    return sendSuccess(res, { data: cached })
  }
  const offers = await Offer.find({ status: 'Active' })
    .sort({ createdAt: -1 })
    .select('title discount validTill')
    .lean()
  setCachedStoreData('store:offers', offers)
  return sendSuccess(res, { data: offers })
})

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
  invalidateStoreCache()
  if (offer.status === 'Active') {
    notifyAllCustomers({
      title: `✨ ${offer.title}`,
      body: `${offer.discount} • Valid till ${offer.validTill}. Tap to explore luxury beauty deals!`,
      type: 'offer',
      data: { offerId: String(offer._id) },
      sentByAdmin: false,
    }).catch(() => {})
  }
  return sendSuccess(res, { statusCode: 201, message: 'Offer created', data: offer })
})

export const updateOffer = asyncHandler(async (req, res) => {
  const updated = await Offer.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  }).lean()
  if (!updated) throw createHttpError('Offer not found', 404)
  invalidateStoreCache()
  return sendSuccess(res, { message: 'Offer updated', data: updated })
})

export const deleteOffer = asyncHandler(async (req, res) => {
  const deleted = await Offer.findByIdAndDelete(req.params.id).lean()
  if (!deleted) throw createHttpError('Offer not found', 404)
  invalidateStoreCache()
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
  if (coupon.status === 'Active') {
    notifyAllCustomers({
      title: `🎟️ New Coupon Code: ${coupon.code}`,
      body: `Enjoy ${coupon.discount} on your next Outline Belle order using code ${coupon.code}!`,
      type: 'promo',
      data: { couponCode: coupon.code },
      sentByAdmin: false,
    }).catch(() => {})
  }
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

export const getPublicCoupons = asyncHandler(async (req, res) => {
  const coupons = await Coupon.find({
    status: 'Active',
    $expr: { $lt: ['$usedCount', '$usageLimit'] },
  })
    .sort({ createdAt: -1 })
    .select('code discount')
    .lean()

  return sendSuccess(res, { data: coupons })
})

export const validatePublicCoupon = asyncHandler(async (req, res) => {
  const { code, subtotal = 0 } = req.body
  const result = await validateCouponCode(code, Math.max(0, Number(subtotal) || 0))
  return sendSuccess(res, {
    message: `Coupon ${result.code} applied`,
    data: {
      code: result.code,
      discountText: result.discountText,
      discountAmount: result.discountAmount,
    },
  })
})
