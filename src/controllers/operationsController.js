import Complaint from '../models/Complaint.js'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import Product from '../models/Product.js'
import Refund from '../models/Refund.js'
import User from '../models/User.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { createHttpError } from '../utils/httpError.js'
import { notifyUser } from '../utils/notificationService.js'
import { invalidateStoreCache } from '../utils/storeCache.js'

/* ─── Orders & Tracking ───────────────────────────────────────────────────── */
export const trackPublicOrder = asyncHandler(async (req, res) => {
  const rawOrderId = String(req.query.orderId || '')
    .trim()
    .replace(/^#/, '')
    .toUpperCase()
  const rawContact = String(req.query.contact || '').trim().toLowerCase()

  if (!rawOrderId) {
    throw createHttpError('Please enter an Order ID or Tracking ID', 400)
  }

  const order = await Order.findOne({
    $or: [{ orderNumber: rawOrderId }, { trackingId: rawOrderId }],
  })
    .populate('customer', 'email phone')
    .lean()

  if (!order) {
    throw createHttpError('No order found with that Order ID or Tracking ID', 404)
  }

  if (rawContact) {
    const emailMatch =
      order.customer?.email && order.customer.email.toLowerCase() === rawContact
    const cleanContact = rawContact.replace(/\D/g, '')
    const phoneCandidates = [order.address?.phone, order.customer?.phone]
      .filter(Boolean)
      .map((p) => String(p).replace(/\D/g, ''))
    const phoneMatch =
      cleanContact.length >= 6 &&
      phoneCandidates.some((p) => p.endsWith(cleanContact) || cleanContact.endsWith(p))

    if (!emailMatch && !phoneMatch) {
      throw createHttpError('Order ID does not match the provided email or phone', 404)
    }
  }

  return sendSuccess(res, {
    data: {
      id: order.orderNumber,
      orderNumber: order.orderNumber,
      trackingId: order.trackingId,
      courier: order.courier,
      status: order.status,
      createdAt: order.createdAt,
      customerName: order.customerName,
      amount: order.amount,
      shippingFee: order.shippingFee || 0,
      paymentMethod: order.paymentMethod || 'Online',
      itemsCount: order.itemsCount,
      address: order.address || {},
      items: order.items || [],
      timeline: order.timeline || [],
    },
  })
})

export const getOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).lean()
  return sendSuccess(res, { data: orders })
})

const STATUS_STAGE_INDEX = {
  Pending: 0,
  Processing: 1,
  Shipped: 2,
  'Out for Delivery': 3,
  Delivered: 4,
}

const DEFAULT_TIMELINE_LABELS = [
  'Order Placed',
  'Packed & Quality Checked',
  'Shipped',
  'Out for Delivery',
  'Delivered',
]

function buildUpdatedTimeline(existingTimeline, nextStatus, createdAt) {
  const todayLabel = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
  const placedDate = createdAt
    ? new Date(createdAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : todayLabel

  const prevList = Array.isArray(existingTimeline) ? existingTimeline : []

  if (nextStatus === 'Cancelled') {
    const base = prevList.length > 0
      ? prevList.filter((s) => s.done && s.label !== 'Cancelled')
      : [{ label: 'Order Placed', date: placedDate, done: true }]
    return [...base, { label: 'Cancelled', date: todayLabel, done: true }]
  }

  const stageIdx = STATUS_STAGE_INDEX[nextStatus] ?? 0
  return DEFAULT_TIMELINE_LABELS.map((label, idx) => {
    const existingStep = prevList[idx]
    const isDone = idx <= stageIdx
    let dateStr = 'Pending'
    if (isDone) {
      dateStr =
        existingStep?.done && existingStep?.date && existingStep.date !== 'Pending'
          ? existingStep.date
          : idx === 0
            ? placedDate
            : todayLabel
    }
    return { label, date: dateStr, done: isDone }
  })
}

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, trackingId, courier } = req.body
  const existingOrder = await Order.findById(req.params.id)
  if (!existingOrder) throw createHttpError('Order not found', 404)

  if (status) {
    existingOrder.status = status
    existingOrder.timeline = buildUpdatedTimeline(
      existingOrder.timeline,
      status,
      existingOrder.createdAt
    )
  }
  if (trackingId !== undefined) existingOrder.trackingId = trackingId
  if (courier !== undefined) existingOrder.courier = courier

  await existingOrder.save()

  if (status === 'Delivered') {
    await Payment.updateMany(
      {
        $or: [
          { order: existingOrder._id },
          { orderNumber: existingOrder.orderNumber },
        ],
        status: 'Pending',
      },
      { $set: { status: 'Success' } }
    )
  } else if (status === 'Cancelled') {
    await Payment.updateMany(
      {
        $or: [
          { order: existingOrder._id },
          { orderNumber: existingOrder.orderNumber },
        ],
        status: 'Pending',
      },
      { $set: { status: 'Failed' } }
    )
  }

  invalidateStoreCache()

  if (status && existingOrder.customer) {
    const trackingSuffix = existingOrder.trackingId
      ? ` Tracking ID: ${existingOrder.trackingId}${existingOrder.courier ? ` (${existingOrder.courier})` : ''}.`
      : ''
    const statusMessages = {
      Pending: {
        title: `Order Received • ${existingOrder.orderNumber}`,
        body: `We've received your order of ₹${Number(existingOrder.amount || 0)} and will begin preparing it shortly.`,
      },
      Processing: {
        title: `Preparing Your Ritual • ${existingOrder.orderNumber}`,
        body: `Your Outline Belle order is currently being processed with care.`,
      },
      Packed: {
        title: `Order Packed • ${existingOrder.orderNumber}`,
        body: `Great news! Your beauty essentials are packed and ready for dispatch.${trackingSuffix}`,
      },
      Shipped: {
        title: `Order Shipped • ${existingOrder.orderNumber}`,
        body: `Your order is on the way!${trackingSuffix}`,
      },
      'Out for Delivery': {
        title: `Out for Delivery • ${existingOrder.orderNumber}`,
        body: `Your Outline Belle order is out for delivery today. Keep your phone handy!${trackingSuffix}`,
      },
      Delivered: {
        title: `Order Delivered • ${existingOrder.orderNumber}`,
        body: `Your Outline Belle order has been delivered. Thank you for shopping with us!`,
      },
      Cancelled: {
        title: `Order Cancelled • ${existingOrder.orderNumber}`,
        body: `Your order of ₹${Number(existingOrder.amount || 0)} has been cancelled.`,
      },
    }
    const copy = statusMessages[status] || {
      title: `Order Update • ${existingOrder.orderNumber}`,
      body: `Your order status is now "${status}".${trackingSuffix}`,
    }

    notifyUser({
      userId: existingOrder.customer,
      title: copy.title,
      body: copy.body,
      type: 'order',
      data: { orderNumber: existingOrder.orderNumber, status },
    }).catch(() => {})
  }

  return sendSuccess(res, { message: 'Order updated', data: existingOrder.toObject() })
})

/* ─── Payments & Transactions ─────────────────────────────────────────────── */
export const getPayments = asyncHandler(async (req, res) => {
  // Auto-reconcile any Pending COD payments whose order is already Delivered
  const pendingPayments = await Payment.find({ status: 'Pending' })
    .select('order orderNumber')
    .lean()

  if (pendingPayments.length > 0) {
    const orderNumbers = pendingPayments.map((p) => p.orderNumber).filter(Boolean)
    const deliveredOrders = await Order.find({
      orderNumber: { $in: orderNumbers },
      status: 'Delivered',
    })
      .select('orderNumber')
      .lean()

    if (deliveredOrders.length > 0) {
      await Payment.updateMany(
        {
          orderNumber: { $in: deliveredOrders.map((o) => o.orderNumber) },
          status: 'Pending',
        },
        { $set: { status: 'Success' } }
      )
      invalidateStoreCache()
    }
  }

  const [payments, summaryAgg] = await Promise.all([
    Payment.find().sort({ createdAt: -1 }).lean(),
    Payment.aggregate([
      {
        $group: {
          _id: '$status',
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]),
  ])

  const byStatus = summaryAgg.reduce((acc, row) => {
    acc[row._id] = row
    return acc
  }, {})

  const totalCount = payments.length || 1
  const successCount = byStatus.Success?.count || 0

  return sendSuccess(res, {
    data: {
      summary: {
        settledRevenue: byStatus.Success?.total || 0,
        pendingAmount: byStatus.Pending?.total || 0,
        successRate: Number(((successCount / totalCount) * 100).toFixed(1)),
      },
      transactions: payments,
    },
  })
})

/* ─── Users / Customers ───────────────────────────────────────────────────── */
export const getCustomers = asyncHandler(async (req, res) => {
  const [customers, orderStats] = await Promise.all([
    User.find({ role: 'customer' })
      .select('name email phone source isActive createdAt')
      .sort({ createdAt: -1 })
      .lean(),
    Order.aggregate([
      {
        $group: {
          _id: '$customerName',
          ordersCount: { $sum: 1 },
          totalSpent: { $sum: '$amount' },
        },
      },
    ]),
  ])

  const statsMap = orderStats.reduce((acc, row) => {
    acc[row._id] = row
    return acc
  }, {})

  const data = customers.map((user) => ({
    ...user,
    source: user.source || 'web',
    status: user.isActive ? 'Active' : 'Blocked',
    ordersCount: statsMap[user.name]?.ordersCount || 0,
    totalSpent: statsMap[user.name]?.totalSpent || 0,
  }))

  return sendSuccess(res, { data })
})

export const toggleCustomerStatus = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, role: 'customer' })
  if (!user) throw createHttpError('Customer not found', 404)

  user.isActive = !user.isActive
  await user.save()

  return sendSuccess(res, {
    message: `Customer ${user.isActive ? 'unblocked' : 'blocked'}`,
    data: {
      _id: user._id,
      isActive: user.isActive,
      status: user.isActive ? 'Active' : 'Blocked',
    },
  })
})

/* ─── Complaints & Contact Enquiries ──────────────────────────────────────── */
export const submitContactEnquiry = asyncHandler(async (req, res) => {
  const { name, email, phone = '', subject = '', message } = req.body

  if (!name?.trim() || !email?.trim() || !message?.trim()) {
    throw createHttpError('Name, email, and message are required', 400)
  }

  const subjectMap = {
    order: 'Order & Shipping Inquiry',
    product: 'Product Recommendation',
    returns: 'Returns & Refunds',
    wholesale: 'Wholesale / Collaboration',
    feedback: 'General Feedback',
  }

  const resolvedSubject =
    subjectMap[subject] || String(subject || '').trim() || 'Website Contact Enquiry'
  const ticketId = `ENQ-${Math.floor(1000 + Math.random() * 9000)}-${Date.now()
    .toString()
    .slice(-3)}`

  const enquiry = await Complaint.create({
    ticketId,
    type: 'Enquiry',
    customerName: name.trim(),
    email: email.trim(),
    phone: String(phone || '').trim(),
    orderNumber: 'Contact Enquiry',
    subject: resolvedSubject,
    message: message.trim(),
    status: 'Open',
  })

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Enquiry submitted successfully',
    data: {
      ticketId: enquiry.ticketId,
      enquiry,
    },
  })
})

export const getComplaints = asyncHandler(async (req, res) => {
  const complaints = await Complaint.find().sort({ createdAt: -1 }).lean()
  return sendSuccess(res, { data: complaints })
})

export const updateComplaintStatus = asyncHandler(async (req, res) => {
  const { status } = req.body
  const updated = await Complaint.findByIdAndUpdate(
    req.params.id,
    { status },
    { new: true, runValidators: true }
  ).lean()
  if (!updated) throw createHttpError('Complaint not found', 404)
  return sendSuccess(res, { message: 'Complaint updated', data: updated })
})

/* ─── Refunds & Cancellations ─────────────────────────────────────────────── */
export const getRefunds = asyncHandler(async (req, res) => {
  const pendingCancellations = await Refund.find({
    type: 'Cancellation',
    status: 'Pending',
  }).lean()

  if (pendingCancellations.length > 0) {
    const orderNumbers = pendingCancellations.map((r) => r.orderNumber).filter(Boolean)
    const todayLabel = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    await Promise.all([
      Refund.updateMany(
        { _id: { $in: pendingCancellations.map((r) => r._id) } },
        { $set: { status: 'Approved' } }
      ),
      Order.updateMany(
        { orderNumber: { $in: orderNumbers }, status: { $ne: 'Cancelled' } },
        {
          $set: { status: 'Cancelled' },
          $push: {
            timeline: { label: 'Cancelled', date: todayLabel, done: true },
          },
        }
      ),
      Payment.updateMany(
        { orderNumber: { $in: orderNumbers }, status: 'Pending' },
        { $set: { status: 'Failed' } }
      ),
    ])
    invalidateStoreCache()
  }

  const refunds = await Refund.find().sort({ createdAt: -1 }).lean()
  return sendSuccess(res, { data: refunds })
})

export const updateRefundStatus = asyncHandler(async (req, res) => {
  const { status } = req.body
  const updated = await Refund.findByIdAndUpdate(
    req.params.id,
    { status },
    { new: true, runValidators: true }
  ).lean()
  if (!updated) throw createHttpError('Refund request not found', 404)

  if (status === 'Approved' && updated.type === 'Cancellation') {
    const order = await Order.findOne({ orderNumber: updated.orderNumber })
    if (order && order.status !== 'Cancelled') {
      order.status = 'Cancelled'
      order.timeline = buildUpdatedTimeline(
        order.timeline,
        'Cancelled',
        order.createdAt
      )
      await order.save()

      // Restore product stock for cancelled items
      if (Array.isArray(order.items)) {
        for (const item of order.items) {
          if (item.productId && /^[0-9a-fA-F]{24}$/.test(String(item.productId))) {
            await Product.updateOne(
              { _id: item.productId },
              { $inc: { stock: Number(item.qty) || 1 } }
            )
          }
        }
      }

      await Payment.updateMany(
        {
          $or: [{ order: order._id }, { orderNumber: order.orderNumber }],
          status: 'Pending',
        },
        { $set: { status: 'Failed' } }
      )
    }
  }

  invalidateStoreCache()

  if (updated.customer) {
    notifyUser({
      userId: updated.customer,
      title: `${updated.type || 'Refund'} ${status} • ${updated.orderNumber}`,
      body: `Your ${String(updated.type || 'refund').toLowerCase()} request of ₹${Number(updated.amount || 0)} is ${status}.`,
      type: 'order',
      data: { orderNumber: updated.orderNumber, refundStatus: status },
    }).catch(() => {})
  }

  return sendSuccess(res, { message: 'Refund request updated', data: updated })
})
