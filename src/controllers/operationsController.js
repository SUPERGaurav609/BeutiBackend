import Complaint from '../models/Complaint.js'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import Refund from '../models/Refund.js'
import User from '../models/User.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { createHttpError } from '../utils/httpError.js'

/* ─── Orders & Tracking ───────────────────────────────────────────────────── */
export const getOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).lean()
  return sendSuccess(res, { data: orders })
})

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, trackingId, courier } = req.body
  const updates = {}
  if (status) updates.status = status
  if (trackingId !== undefined) updates.trackingId = trackingId
  if (courier !== undefined) updates.courier = courier

  const order = await Order.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  }).lean()
  if (!order) throw createHttpError('Order not found', 404)

  return sendSuccess(res, { message: 'Order updated', data: order })
})

/* ─── Payments & Transactions ─────────────────────────────────────────────── */
export const getPayments = asyncHandler(async (req, res) => {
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
      .select('name email phone isActive createdAt')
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

/* ─── Complaints ──────────────────────────────────────────────────────────── */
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
  return sendSuccess(res, { message: 'Refund request updated', data: updated })
})
