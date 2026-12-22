import Coupon from '../models/Coupon.js'

/**
 * Parse a coupon discount string (e.g. "10%", "15% OFF", "₹200", "200")
 * and compute the discount amount against a given subtotal.
 */
export function calculateCouponDiscount(discountText, subtotal) {
  const text = String(discountText || '').trim()
  const numericMatch = text.match(/(\d+(?:\.\d+)?)/)
  if (!numericMatch) return 0

  const value = Number(numericMatch[1])
  if (!Number.isFinite(value) || value <= 0) return 0

  if (text.includes('%')) {
    return Math.min(subtotal, Math.round((subtotal * value) / 100))
  }
  return Math.min(subtotal, Math.round(value))
}

/**
 * Validate an active coupon code from MongoDB and compute its discount.
 */
export async function validateCouponCode(rawCode, subtotal) {
  const code = String(rawCode || '').trim().toUpperCase()
  if (!code) {
    const err = new Error('Please enter a coupon code')
    err.statusCode = 400
    throw err
  }

  const coupon = await Coupon.findOne({ code })
  if (!coupon || coupon.status !== 'Active') {
    const err = new Error('Invalid or inactive coupon code')
    err.statusCode = 400
    throw err
  }

  if (coupon.usedCount >= coupon.usageLimit) {
    const err = new Error('This coupon has reached its usage limit')
    err.statusCode = 400
    throw err
  }

  const discountAmount = calculateCouponDiscount(coupon.discount, subtotal)
  return {
    coupon,
    code: coupon.code,
    discountText: coupon.discount,
    discountAmount,
  }
}
