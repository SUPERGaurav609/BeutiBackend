import crypto from 'crypto'
import mongoose from 'mongoose'
import { env } from '../config/env.js'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import Product from '../models/Product.js'
import Refund from '../models/Refund.js'
import User from '../models/User.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { invalidateStoreCache } from '../utils/storeCache.js'
import { validateCouponCode } from '../utils/couponHelper.js'
import { notifyUser } from '../utils/notificationService.js'
import { signAuthToken } from '../utils/token.js'

function createHttpError(message, statusCode) {
  const err = new Error(message)
  err.statusCode = statusCode
  return err
}

function resolveClientSource(req) {
  const raw = String(
    req.body?.source || req.headers['x-client-platform'] || ''
  )
    .trim()
    .toLowerCase()
  return raw === 'app' ? 'app' : 'web'
}

export const registerCustomer = asyncHandler(async (req, res) => {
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

  const customer = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    phone: phone.trim(),
    password,
    role: 'customer',
    source: resolveClientSource(req),
    lastLoginAt: new Date(),
  })

  const token = signAuthToken(customer)

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Account registered successfully',
    data: {
      customer: customer.toSafeJSON(),
      token,
    },
  })
})

export const loginCustomer = asyncHandler(async (req, res) => {
  const { email, password } = req.body

  if (!email?.trim() || !password) {
    throw createHttpError('Email and password are required', 400)
  }

  const normalizedEmail = email.trim().toLowerCase()
  const customer = await User.findOne({ email: normalizedEmail }).select('+password')

  if (!customer || !(await customer.comparePassword(password))) {
    throw createHttpError('Invalid email or password', 401)
  }

  if (customer.role !== 'customer') {
    throw createHttpError(
      'Access denied: please use a customer account to log in',
      403
    )
  }

  if (!customer.isActive) {
    throw createHttpError('Your account is currently disabled', 403)
  }

  customer.lastLoginAt = new Date()
  const source = resolveClientSource(req)
  const updateFields = { lastLoginAt: customer.lastLoginAt }
  if (!customer.source || source === 'app') {
    customer.source = source
    updateFields.source = source
  }
  await User.updateOne(
    { _id: customer._id },
    { $set: updateFields }
  )

  const token = signAuthToken(customer)

  return sendSuccess(res, {
    message: 'Login successful',
    data: {
      customer: customer.toSafeJSON(),
      token,
    },
  })
})

function normalizeMobileNumber(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '')
  if (digits.length < 10) {
    throw createHttpError('Please enter a valid 10-digit mobile number', 400)
  }
  return digits.slice(-10)
}

export const sendCustomerOtp = asyncHandler(async (req, res) => {
  const phone = normalizeMobileNumber(req.body?.phone)
  const existing = await User.exists({
    role: 'customer',
    phone: { $regex: `${phone}$` },
  })

  return sendSuccess(res, {
    message: 'OTP sent successfully',
    data: {
      phone,
      isExistingUser: Boolean(existing),
    },
  })
})

export const verifyCustomerOtp = asyncHandler(async (req, res) => {
  const phone = normalizeMobileNumber(req.body?.phone)
  const otp = String(req.body?.otp || '').trim()

  if (otp !== '1234') {
    throw createHttpError('Invalid OTP. Please enter 1234.', 400)
  }

  let customer = await User.findOne({
    role: 'customer',
    phone: { $regex: `${phone}$` },
  })

  let isNewUser = false
  if (customer) {
    if (!customer.isActive) {
      throw createHttpError('Your account is currently disabled', 403)
    }
    customer.lastLoginAt = new Date()
    const source = resolveClientSource(req)
    const updateFields = { lastLoginAt: customer.lastLoginAt }
    if (!customer.source || source === 'app') {
      customer.source = source
      updateFields.source = source
    }
    await User.updateOne({ _id: customer._id }, { $set: updateFields })
  } else {
    isNewUser = true
    customer = await User.create({
      name: 'OutlineBelle Guest',
      email: `${phone}@phone.outlinebelle.local`,
      phone,
      password: crypto.randomBytes(16).toString('hex'),
      role: 'customer',
      source: resolveClientSource(req),
      lastLoginAt: new Date(),
    })
  }

  const needsProfileSetup =
    isNewUser ||
    !customer.name?.trim() ||
    customer.name === 'Outline Belle Guest' ||
    customer.name === 'OutlineBelle Guest' ||
    !customer.email ||
    customer.email.endsWith('@phone.outlinebelle.local')

  const token = signAuthToken(customer)

  return sendSuccess(res, {
    statusCode: isNewUser ? 201 : 200,
    message: isNewUser
      ? 'Account created! Complete your profile to continue.'
      : 'Login successful',
    data: {
      customer: customer.toSafeJSON(),
      token,
      isNewUser,
      needsProfileSetup,
    },
  })
})

export const getCustomerProfile = asyncHandler(async (req, res) => {
  const customer = await User.findById(req.user._id)
  if (!customer) {
    throw createHttpError('Customer not found', 404)
  }

  let dirty = false
  if (resolveClientSource(req) === 'app' && customer.source !== 'app') {
    customer.source = 'app'
    dirty = true
  }

  // Auto-sync address from latest placed order if customer has no saved addresses yet
  if (customer.addresses.length === 0) {
    const latestOrder = await Order.findOne({ customer: customer._id })
      .sort({ createdAt: -1 })
      .select('address customerName')
      .lean()

    if (latestOrder?.address?.line && latestOrder?.address?.city) {
      const parts = String(latestOrder.address.city)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const city = parts[0] || ''
      const state = parts[1] || 'Uttar Pradesh'
      const pincode = parts[2] || ''

      customer.addresses.push({
        label: 'Home',
        name: latestOrder.address.name || latestOrder.customerName || customer.name,
        phone: latestOrder.address.phone || customer.phone || '',
        line1: latestOrder.address.line,
        city,
        state,
        pincode,
        isDefault: true,
      })
      dirty = true
    }
  }

  if (dirty) {
    await customer.save()
  }

  return sendSuccess(res, {
    message: 'Profile fetched successfully',
    data: {
      customer: customer.toSafeJSON(),
    },
  })
})

export const updateCustomerProfile = asyncHandler(async (req, res) => {
  const { name, email, phone, skinType, address } = req.body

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

  const updateOps = {
    $set: {
      name: name.trim(),
      email: normalizedEmail,
      phone: (phone ?? '').trim(),
      ...(skinType ? { skinType: String(skinType).trim() } : {}),
    },
  }

  if (
    address &&
    typeof address === 'object' &&
    String(address.line1 || '').trim() &&
    String(address.city || '').trim()
  ) {
    updateOps.$push = {
      addresses: {
        label: String(address.label || 'Home').trim(),
        name: String(address.name || name).trim(),
        phone: String(address.phone || phone || '').trim(),
        line1: String(address.line1).trim(),
        city: String(address.city).trim(),
        state: String(address.state || 'Uttar Pradesh').trim(),
        pincode: String(address.pincode || '226001').trim(),
        isDefault: address.isDefault !== false,
      },
    }
  }

  const updated = await User.findByIdAndUpdate(
    req.user._id,
    updateOps,
    { new: true, runValidators: true }
  ).select('_id name email phone avatar skinType rewardPoints addresses wishlist role isActive lastLoginAt createdAt')

  return sendSuccess(res, {
    message: 'Profile updated successfully',
    data: {
      customer: updated.toSafeJSON(),
    },
  })
})

export const changeCustomerPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body

  if (!currentPassword || !newPassword) {
    throw createHttpError('Current password and new password are required', 400)
  }

  if (newPassword.length < 6) {
    throw createHttpError('New password must be at least 6 characters', 400)
  }

  const customer = await User.findById(req.user._id).select('+password')
  if (!customer || !(await customer.comparePassword(currentPassword))) {
    throw createHttpError('Current password is incorrect', 401)
  }

  customer.password = newPassword
  await customer.save()

  const token = signAuthToken(customer)

  return sendSuccess(res, {
    message: 'Password changed successfully',
    data: { token },
  })
})

export const getCustomerOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ customer: req.user._id })
    .sort({ createdAt: -1 })
    .lean()

  const orderNumbers = orders.map((o) => o.orderNumber).filter(Boolean)
  const refunds =
    orderNumbers.length > 0
      ? await Refund.find({ orderNumber: { $in: orderNumbers } })
          .sort({ createdAt: -1 })
          .lean()
      : []

  const refundByOrder = refunds.reduce((acc, r) => {
    if (!acc[r.orderNumber]) acc[r.orderNumber] = r
    return acc
  }, {})

  // Auto-reconcile any legacy Pending Cancellation requests so order shows Cancelled everywhere
  const legacyPendingCancels = refunds.filter(
    (r) => r.type === 'Cancellation' && r.status === 'Pending'
  )
  if (legacyPendingCancels.length > 0) {
    const cancelOrderNums = legacyPendingCancels.map((r) => r.orderNumber)
    await Promise.all([
      Refund.updateMany(
        { _id: { $in: legacyPendingCancels.map((r) => r._id) } },
        { $set: { status: 'Approved' } }
      ),
      Order.updateMany(
        { orderNumber: { $in: cancelOrderNums }, status: { $ne: 'Cancelled' } },
        { $set: { status: 'Cancelled' } }
      ),
      Payment.updateMany(
        { orderNumber: { $in: cancelOrderNums }, status: 'Pending' },
        { $set: { status: 'Failed' } }
      ),
    ])
    legacyPendingCancels.forEach((r) => {
      r.status = 'Approved'
    })
    orders.forEach((o) => {
      if (cancelOrderNums.includes(o.orderNumber)) {
        o.status = 'Cancelled'
      }
    })
  }

  const publicBaseUrl = `${req.protocol}://${req.get('host')}`
  const enrichedOrders = orders.map((order) => ({
    ...order,
    items: Array.isArray(order.items)
      ? order.items.map((item) => {
          const img = String(item.image || '')
          if (img.startsWith('data:image/') && item.productId) {
            return {
              ...item,
              image: `${publicBaseUrl}/api/store/products/${item.productId}/image/0`,
            }
          }
          if (img.startsWith('/api/store/')) {
            return { ...item, image: `${publicBaseUrl}${img}` }
          }
          return item
        })
      : [],
    refundRequest: refundByOrder[order.orderNumber] || null,
  }))

  return sendSuccess(res, {
    message: 'Orders fetched successfully',
    data: { orders: enrichedOrders },
  })
})

export const requestCustomerOrderAction = asyncHandler(async (req, res) => {
  const { orderNumber } = req.params
  const { type = 'Cancellation', reason } = req.body

  if (!reason?.trim()) {
    throw createHttpError('Please provide a reason for your request', 400)
  }

  const normalizedType = ['Cancellation', 'Return', 'Refund'].includes(type)
    ? type
    : 'Cancellation'

  const order = await Order.findOne({
    orderNumber: String(orderNumber).trim(),
    customer: req.user._id,
  })

  if (!order) {
    throw createHttpError('Order not found', 404)
  }

  if (normalizedType === 'Cancellation') {
    if (!['Pending', 'Processing'].includes(order.status)) {
      throw createHttpError(
        `Order in "${order.status}" status cannot be cancelled. You may request a return after delivery.`,
        400
      )
    }
  } else if (order.status !== 'Delivered') {
    throw createHttpError(
      'Return or refund requests can only be raised for delivered orders',
      400
    )
  }

  const existingRequest = await Refund.findOne({
    orderNumber: order.orderNumber,
    status: { $in: ['Pending', 'Approved'] },
  }).lean()

  if (existingRequest) {
    throw createHttpError(
      `A ${existingRequest.type.toLowerCase()} request (${existingRequest.requestId}) already exists for this order`,
      409
    )
  }

  const prefix = normalizedType === 'Cancellation' ? 'CAN' : 'RET'
  const requestId = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}-${Date.now()
    .toString()
    .slice(-3)}`

  if (normalizedType === 'Cancellation') {
    const todayLabel = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    const existingDone = Array.isArray(order.timeline)
      ? order.timeline.filter((s) => s.done && s.label !== 'Cancelled')
      : []
    order.status = 'Cancelled'
    order.timeline = [
      ...(existingDone.length > 0
        ? existingDone
        : [{ label: 'Order Placed', date: todayLabel, done: true }]),
      { label: 'Cancelled', date: todayLabel, done: true },
    ]

    const stockRestores = Array.isArray(order.items)
      ? order.items
          .filter(
            (item) =>
              item.productId &&
              mongoose.Types.ObjectId.isValid(String(item.productId))
          )
          .map((item) =>
            Product.updateOne(
              { _id: item.productId },
              { $inc: { stock: Number(item.qty) || 1 } }
            )
          )
      : []

    const [created] = await Promise.all([
      Refund.create({
        requestId,
        order: order._id,
        customer: req.user._id,
        orderNumber: order.orderNumber,
        customerName: order.customerName || req.user.name,
        type: 'Cancellation',
        reason: reason.trim(),
        amount: Number(order.amount || 0),
        status: 'Approved',
      }),
      order.save(),
      Payment.updateMany(
        {
          $or: [{ order: order._id }, { orderNumber: order.orderNumber }],
          status: 'Pending',
        },
        { $set: { status: 'Failed' } }
      ),
      ...stockRestores,
    ])

    invalidateStoreCache()

    notifyUser({
      userId: req.user._id,
      title: `Order ${order.orderNumber} Cancelled`,
      body: `Your order of ₹${Number(order.amount || 0)} has been cancelled.`,
      type: 'order',
      data: { orderNumber: order.orderNumber, status: 'Cancelled' },
    }).catch(() => {})

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Order cancelled successfully',
      data: {
        refundRequest: created,
        order: order.toObject(),
      },
    })
  }

  const created = await Refund.create({
    requestId,
    order: order._id,
    customer: req.user._id,
    orderNumber: order.orderNumber,
    customerName: order.customerName || req.user.name,
    type: normalizedType,
    reason: reason.trim(),
    amount: Number(order.amount || 0),
    status: 'Pending',
  })

  invalidateStoreCache()

  return sendSuccess(res, {
    statusCode: 201,
    message: `${normalizedType} request submitted successfully`,
    data: { refundRequest: created },
  })
})

export const addCustomerAddress = asyncHandler(async (req, res) => {
  const {
    label = 'Home',
    name,
    phone,
    line1,
    city,
    state,
    pincode,
    isDefault = false,
  } = req.body

  if (!name?.trim() || !phone?.trim() || !line1?.trim() || !city?.trim() || !state?.trim() || !pincode?.trim()) {
    throw createHttpError('All address fields are required', 400)
  }

  const customer = await User.findById(req.user._id)
  if (!customer) {
    throw createHttpError('Customer not found', 404)
  }

  const makeDefault = Boolean(isDefault) || customer.addresses.length === 0
  if (makeDefault) {
    customer.addresses.forEach((addr) => {
      addr.isDefault = false
    })
  }

  customer.addresses.push({
    label: label.trim() || 'Home',
    name: name.trim(),
    phone: phone.trim(),
    line1: line1.trim(),
    city: city.trim(),
    state: state.trim(),
    pincode: pincode.trim(),
    isDefault: makeDefault,
  })

  await customer.save()

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Address added successfully',
    data: { customer: customer.toSafeJSON() },
  })
})

export const updateCustomerAddress = asyncHandler(async (req, res) => {
  const { addressId } = req.params
  const {
    label = 'Home',
    name,
    phone,
    line1,
    city,
    state,
    pincode,
    isDefault,
  } = req.body

  if (!name?.trim() || !phone?.trim() || !line1?.trim() || !city?.trim() || !state?.trim() || !pincode?.trim()) {
    throw createHttpError('All address fields are required', 400)
  }

  const customer = await User.findById(req.user._id)
  if (!customer) {
    throw createHttpError('Customer not found', 404)
  }

  const target = customer.addresses.find(
    (addr) => String(addr._id) === String(addressId)
  )
  if (!target) {
    throw createHttpError('Address not found', 404)
  }

  if (isDefault) {
    customer.addresses.forEach((addr) => {
      addr.isDefault = false
    })
  }

  target.label = label.trim() || target.label || 'Home'
  target.name = name.trim()
  target.phone = phone.trim()
  target.line1 = line1.trim()
  target.city = city.trim()
  target.state = state.trim()
  target.pincode = pincode.trim()
  if (isDefault !== undefined) {
    target.isDefault = Boolean(isDefault)
  }

  await customer.save()

  return sendSuccess(res, {
    message: 'Address updated successfully',
    data: { customer: customer.toSafeJSON() },
  })
})

export const deleteCustomerAddress = asyncHandler(async (req, res) => {
  const { addressId } = req.params
  const customer = await User.findById(req.user._id)
  if (!customer) {
    throw createHttpError('Customer not found', 404)
  }

  customer.addresses = customer.addresses.filter(
    (addr) => String(addr._id) !== String(addressId)
  )

  if (
    customer.addresses.length > 0 &&
    !customer.addresses.some((addr) => addr.isDefault)
  ) {
    customer.addresses[0].isDefault = true
  }

  await customer.save()

  return sendSuccess(res, {
    message: 'Address removed successfully',
    data: { customer: customer.toSafeJSON() },
  })
})

export const setDefaultCustomerAddress = asyncHandler(async (req, res) => {
  const { addressId } = req.params
  const customer = await User.findById(req.user._id)
  if (!customer) {
    throw createHttpError('Customer not found', 404)
  }

  let found = false
  customer.addresses.forEach((addr) => {
    const isMatch = String(addr._id) === String(addressId)
    if (isMatch) found = true
    addr.isDefault = isMatch
  })

  if (!found) {
    throw createHttpError('Address not found', 404)
  }

  await customer.save()

  return sendSuccess(res, {
    message: 'Default address updated',
    data: { customer: customer.toSafeJSON() },
  })
})

export const addCustomerWishlist = asyncHandler(async (req, res) => {
  const { productId, name, size = '', price, originalPrice = 0, image = '' } = req.body

  if (!productId || !name || price === undefined) {
    throw createHttpError('Product ID, name, and price are required', 400)
  }

  const customer = await User.findById(req.user._id)
  if (!customer) {
    throw createHttpError('Customer not found', 404)
  }

  const exists = customer.wishlist.some(
    (item) => item.productId === String(productId)
  )
  if (!exists) {
    customer.wishlist.push({
      productId: String(productId),
      name: String(name),
      size: String(size),
      price: Number(price),
      originalPrice: Number(originalPrice) || Number(price),
      image: String(image),
    })
    await customer.save()
  }

  return sendSuccess(res, {
    message: 'Wishlist updated',
    data: { customer: customer.toSafeJSON() },
  })
})

export const removeCustomerWishlist = asyncHandler(async (req, res) => {
  const { productId } = req.params
  const customer = await User.findById(req.user._id)
  if (!customer) {
    throw createHttpError('Customer not found', 404)
  }

  customer.wishlist = customer.wishlist.filter(
    (item) => item.productId !== String(productId)
  )
  await customer.save()

  return sendSuccess(res, {
    message: 'Item removed from wishlist',
    data: { customer: customer.toSafeJSON() },
  })
})

async function resolveCartPricing({ items = [], deliveryMethod = 'standard', couponCode = '' }) {
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError('Your cart is empty', 400)
  }

  const fetchedProducts = await Promise.all(
    items.map(async (rawItem) => {
      const rawId = String(rawItem.productId || rawItem._id || rawItem.id || '').trim()
      if (!rawId && !rawItem.name) return null
      const projection = {
        name: 1,
        price: 1,
        stock: 1,
        netQuantity: 1,
        shippingType: 1,
        shippingCharge: 1,
        status: 1,
        sku: 1,
      }
      if (rawId) {
        const query = mongoose.Types.ObjectId.isValid(rawId)
          ? { _id: rawId }
          : { sku: rawId }
        const byIdOrSku = await Product.findOne(query, projection).lean()
        if (byIdOrSku) return byIdOrSku
      }
      if (rawItem.name) {
        return Product.findOne({ name: String(rawItem.name).trim(), status: 'Active' }, projection).lean()
      }
      return null
    })
  )

  const resolvedItems = []
  let subtotal = 0
  let totalQty = 0

  for (let idx = 0; idx < items.length; idx++) {
    const rawItem = items[idx]
    const qty = Math.max(1, Math.floor(Number(rawItem.qty) || 1))
    const rawId = String(rawItem.productId || rawItem._id || rawItem.id || '').trim()
    const product = fetchedProducts[idx]

    if (!rawId || !product || product.status !== 'Active') {
      throw createHttpError(`Product "${rawItem.name || rawId}" is unavailable`, 400)
    }

    if (product.stock < qty) {
      throw createHttpError(
        product.stock === 0
          ? `"${product.name}" is currently out of stock`
          : `Only ${product.stock} unit(s) of "${product.name}" available in stock`,
        400
      )
    }

    const unitPrice = Number(product.price) || 0
    subtotal += unitPrice * qty
    totalQty += qty

    const rawImg = String(rawItem.image || '').trim()
    const safeItemImage =
      rawImg && !rawImg.startsWith('data:image/')
        ? rawImg
        : `/api/store/products/${product._id}/image/0`

    resolvedItems.push({
      productDoc: product,
      qty,
      orderItem: {
        productId: product._id.toString(),
        name: product.name,
        size: rawItem.size || product.netQuantity || 'Standard',
        qty,
        price: unitPrice,
        image: safeItemImage,
      },
    })
  }

  let discountAmount = 0
  let appliedCouponDoc = null
  if (couponCode && String(couponCode).trim()) {
    const validated = await validateCouponCode(couponCode, subtotal)
    discountAmount = validated.discountAmount
    appliedCouponDoc = validated.coupon
  }

  const baseShipping = resolvedItems.reduce((sum, entry) => {
    const prod = entry.productDoc
    if (prod.shippingType === 'paid' && Number(prod.shippingCharge) > 0) {
      return sum + Number(prod.shippingCharge)
    }
    return sum
  }, 0)

  const shippingFee =
    deliveryMethod === 'express' ? Math.max(149, baseShipping) : baseShipping
  const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee)

  return {
    resolvedItems,
    subtotal,
    totalQty,
    discountAmount,
    appliedCouponDoc,
    shippingFee,
    totalAmount,
  }
}

export const createRazorpayOrder = asyncHandler(async (req, res) => {
  const { items = [], deliveryMethod = 'standard', couponCode = '' } = req.body

  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw createHttpError('Razorpay credentials are not configured on the server', 500)
  }

  const { totalAmount } = await resolveCartPricing({
    items,
    deliveryMethod,
    couponCode,
  })

  if (totalAmount <= 0) {
    throw createHttpError('Order total must be greater than ₹0 for online payment', 400)
  }

  const authHeader = Buffer.from(
    `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`
  ).toString('base64')

  const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(totalAmount * 100),
      currency: 'INR',
      receipt: `OB-${Date.now()}`,
    }),
  })

  const rzpData = await rzpResponse.json().catch(() => ({}))
  if (!rzpResponse.ok || !rzpData?.id) {
    throw createHttpError(
      rzpData?.error?.description || 'Failed to initiate Razorpay payment order',
      502
    )
  }

  return sendSuccess(res, {
    message: 'Razorpay order created',
    data: {
      keyId: env.RAZORPAY_KEY_ID,
      orderId: rzpData.id,
      amount: rzpData.amount,
      currency: rzpData.currency || 'INR',
      totalAmount,
    },
  })
})

export const placeCustomerOrder = asyncHandler(async (req, res) => {
  const {
    items = [],
    address = {},
    deliveryMethod = 'standard',
    paymentMethod = 'UPI',
    couponCode = '',
    saveAddress = false,
    razorpayPayment = null,
  } = req.body

  const shippingName = String(address.name || '').trim()
  const shippingPhone = String(address.phone || '').trim()
  const shippingLine = String(address.line || '').trim()
  const shippingCity = String(address.city || '').trim()
  const shippingState = String(address.state || '').trim()
  const shippingPincode = String(address.pincode || '').trim()

  if (!shippingName || !shippingPhone || !shippingLine || !shippingCity) {
    throw createHttpError('Complete shipping name, phone, address, and city are required', 400)
  }

  const isOnlinePayment = String(paymentMethod).toUpperCase() !== 'COD'
  let verifiedPaymentId = ''
  if (isOnlinePayment) {
    const rzpOrderId = String(razorpayPayment?.razorpay_order_id || '').trim()
    const rzpPaymentId = String(razorpayPayment?.razorpay_payment_id || '').trim()
    const rzpSignature = String(razorpayPayment?.razorpay_signature || '').trim()

    if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
      throw createHttpError('Razorpay payment verification details are required', 400)
    }
    if (!env.RAZORPAY_KEY_SECRET) {
      throw createHttpError('Razorpay secret is not configured on the server', 500)
    }

    const expectedSig = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest('hex')

    if (expectedSig !== rzpSignature) {
      throw createHttpError('Razorpay payment signature verification failed', 400)
    }
    verifiedPaymentId = rzpPaymentId
  }

  const [customer, pricing] = await Promise.all([
    User.findById(req.user._id).select('name email phone addresses').lean(),
    resolveCartPricing({ items, deliveryMethod, couponCode }),
  ])

  if (!customer) {
    throw createHttpError('Customer not found', 404)
  }

  const {
    resolvedItems,
    totalQty,
    appliedCouponDoc,
    shippingFee,
    totalAmount,
  } = pricing

  const now = new Date()
  const formattedDate = now.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
  const randomSuffix = Math.floor(1000 + Math.random() * 9000)
  const orderNumber = `OB-${now.getFullYear().toString().slice(-2)}${String(
    now.getMonth() + 1
  ).padStart(2, '0')}-${randomSuffix}`
  const trackingId = `TRK${Date.now().toString().slice(-8)}`

  const cityDisplay = [shippingCity, shippingState, shippingPincode]
    .filter(Boolean)
    .join(', ')

  // Execute stock decrements, coupon usage increment, and Order creation in parallel
  const stockUpdates = resolvedItems.map((entry) =>
    Product.updateOne(
      { _id: entry.productDoc._id },
      { $inc: { stock: -entry.qty, soldCount: entry.qty } }
    )
  )

  const couponUpdate = appliedCouponDoc
    ? [
        appliedCouponDoc.constructor.updateOne(
          { _id: appliedCouponDoc._id },
          { $inc: { usedCount: 1 } }
        ),
      ]
    : []

  const [order] = await Promise.all([
    Order.create({
      orderNumber,
      customer: customer._id,
      customerName: shippingName || customer.name,
      itemsCount: totalQty,
      amount: totalAmount,
      shippingFee,
      paymentMethod,
      trackingId,
      courier: deliveryMethod === 'express' ? 'BlueDart Express' : 'Delhivery Standard',
      address: {
        name: shippingName,
        line: shippingLine,
        city: cityDisplay,
        phone: shippingPhone,
      },
      items: resolvedItems.map((entry) => entry.orderItem),
      timeline: [
        { label: 'Order Placed', date: formattedDate, done: true },
        { label: 'Packed & Quality Checked', date: 'Pending', done: false },
        { label: 'Shipped', date: 'Pending', done: false },
        { label: 'Out for Delivery', date: 'Pending', done: false },
        { label: 'Delivered', date: 'Pending', done: false },
      ],
      status: 'Pending',
    }),
    ...stockUpdates,
    ...couponUpdate,
  ])

  invalidateStoreCache()

  const paymentStatus = paymentMethod === 'COD' ? 'Pending' : 'Success'
  const shouldSaveNewAddress =
    saveAddress &&
    shippingLine &&
    shippingCity &&
    !(customer.addresses || []).some(
      (addr) =>
        addr.line1?.toLowerCase() === shippingLine.toLowerCase() &&
        (shippingPincode
          ? addr.pincode === shippingPincode
          : addr.city?.toLowerCase() === shippingCity.toLowerCase())
    )

  const addressPushPromise = shouldSaveNewAddress
    ? User.updateOne(
        { _id: customer._id },
        {
          $push: {
            addresses: {
              label: 'Home',
              name: shippingName,
              phone: shippingPhone,
              line1: shippingLine,
              city: shippingCity,
              state: shippingState || 'Uttar Pradesh',
              pincode: shippingPincode || '',
              isDefault: (customer.addresses || []).length === 0,
            },
          },
        }
      )
    : Promise.resolve()

  const [payment] = await Promise.all([
    Payment.create({
      txnId:
          verifiedPaymentId ||
          `TXN-${Date.now().toString().slice(-6)}-${randomSuffix}`,
      order: order._id,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      method: paymentMethod,
      amount: totalAmount,
      status: paymentStatus,
    }),
    addressPushPromise,
  ])

  notifyUser({
    userId: customer._id,
    title: `Order Confirmed • ${order.orderNumber}`,
    body: `Thank you! Your order of ₹${totalAmount} (${paymentMethod}) has been placed.`,
    type: 'order',
    data: { orderNumber: order.orderNumber, status: order.status },
  }).catch(() => {})

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Order placed successfully',
    data: {
      order,
      payment,
    },
  })
})
