import Complaint from '../models/Complaint.js'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import Product from '../models/Product.js'
import Refund from '../models/Refund.js'
import User from '../models/User.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { getCachedStoreData, setCachedStoreData } from '../utils/storeCache.js'

const RANGE_DAYS = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
  '1Y': 365,
}

export const getDashboardStats = asyncHandler(async (req, res) => {
  const rangeKey = RANGE_DAYS[req.query.range] ? req.query.range : '30D'
  const cacheKey = `admin:dashboard:${rangeKey}`
  const cached = getCachedStoreData(cacheKey)
  if (cached) {
    return sendSuccess(res, {
      message: 'Dashboard data fetched',
      data: cached,
    })
  }

  const days = RANGE_DAYS[rangeKey]
  const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  const [
    totalProducts,
    totalOrders,
    totalCustomers,
    revenueAgg,
    statusBreakdown,
    recentOrders,
    topProducts,
    salesSeriesAgg,
    pendingAlertsCount,
  ] = await Promise.all([
    Product.countDocuments(),
    Order.countDocuments({ createdAt: { $gte: sinceDate } }),
    User.countDocuments({ role: 'customer' }),
    Payment.aggregate([
      { $match: { status: 'Success', createdAt: { $gte: sinceDate } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Order.aggregate([
      { $match: { createdAt: { $gte: sinceDate } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Order.find()
      .sort({ createdAt: -1 })
      .allowDiskUse(true)
      .limit(5)
      .select('orderNumber customerName amount status createdAt')
      .lean(),
    Product.aggregate([
      { $project: { name: 1, price: 1, soldCount: 1, sku: 1 } },
      { $sort: { soldCount: -1 } },
      { $limit: 3 },
    ]),
    Order.aggregate([
      { $match: { createdAt: { $gte: sinceDate } } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
          },
          total: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Promise.all([
      Order.countDocuments({ status: 'Pending' }),
      Complaint.countDocuments({ status: { $ne: 'Resolved' } }),
      Refund.countDocuments({ status: 'Pending' }),
    ]).then(([o, c, r]) => o + c + r),
  ])

  const totalRevenue = revenueAgg[0]?.total || 0

  const statusCountMap = statusBreakdown.reduce((acc, item) => {
    acc[item._id] = item.count
    return acc
  }, {})

  const safeOrderTotal = totalOrders > 0 ? totalOrders : 0
  const toPct = (count) =>
    safeOrderTotal === 0 ? 0 : Number(((count / safeOrderTotal) * 100).toFixed(1))

  const processingCount =
    (statusCountMap.Processing || 0) +
    (statusCountMap.Shipped || 0) +
    (statusCountMap['Out for Delivery'] || 0)

  const orderStatus = [
    {
      label: 'Delivered',
      count: statusCountMap.Delivered || 0,
      percent: toPct(statusCountMap.Delivered || 0),
      color: '#5e0710',
    },
    {
      label: 'Processing',
      count: processingCount,
      percent: toPct(processingCount),
      color: '#d8a657',
    },
    {
      label: 'Pending',
      count: statusCountMap.Pending || 0,
      percent: toPct(statusCountMap.Pending || 0),
      color: '#efc2bc',
    },
    {
      label: 'Cancelled',
      count: statusCountMap.Cancelled || 0,
      percent: toPct(statusCountMap.Cancelled || 0),
      color: '#d6d3d1',
    },
  ]

  const salesSeries = salesSeriesAgg.map((entry) => ({
    label: entry._id,
    value: entry.total,
    display: `₹${Number(entry.total).toLocaleString('en-IN')}`,
  }))

  const payload = {
    range: rangeKey,
    pendingAlertsCount,
    kpis: {
      totalProducts,
      totalOrders,
      totalCustomers,
      totalRevenue,
    },
    orderStatus,
    salesSeries,
    recentOrders,
    topProducts,
  }

  setCachedStoreData(cacheKey, payload, 20 * 1000)

  return sendSuccess(res, {
    message: 'Dashboard data fetched',
    data: payload,
  })
})
