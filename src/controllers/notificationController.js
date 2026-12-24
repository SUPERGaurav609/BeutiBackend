import { fileToBase64DataUrl } from '../middlewares/uploadMiddleware.js'
import Notification from '../models/Notification.js'
import User from '../models/User.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { createHttpError } from '../utils/httpError.js'
import { notifyAllCustomers, notifyUser } from '../utils/notificationService.js'

export const registerFcmToken = asyncHandler(async (req, res) => {
  const token = String(req.body?.token || '').trim()
  const platformRaw = String(req.body?.platform || 'android').trim().toLowerCase()
  const platform = ['android', 'ios', 'web'].includes(platformRaw) ? platformRaw : 'android'

  if (!token) {
    throw createHttpError('FCM token is required', 400)
  }

  // Ensure token is only attached to the currently authenticated user
  await User.updateMany(
    { _id: { $ne: req.user._id }, 'fcmTokens.token': token },
    { $pull: { fcmTokens: { token } } }
  )

  await User.updateOne(
    { _id: req.user._id },
    { $pull: { fcmTokens: { token } } }
  )

  await User.updateOne(
    { _id: req.user._id },
    {
      $push: {
        fcmTokens: {
          $each: [{ token, platform, updatedAt: new Date() }],
          $slice: -5,
        },
      },
    }
  )

  return sendSuccess(res, {
    message: 'FCM token registered successfully',
    data: { registered: true },
  })
})

export const removeFcmToken = asyncHandler(async (req, res) => {
  const token = String(req.body?.token || '').trim()
  if (!token) {
    throw createHttpError('FCM token is required', 400)
  }

  await User.updateOne(
    { _id: req.user._id },
    { $pull: { fcmTokens: { token } } }
  )

  return sendSuccess(res, {
    message: 'FCM token removed successfully',
    data: { removed: true },
  })
})

export const registerWebPushSubscription = asyncHandler(async (req, res) => {
  const endpoint = String(req.body?.endpoint || '').trim()
  const p256dh = String(req.body?.keys?.p256dh || '').trim()
  const auth = String(req.body?.keys?.auth || '').trim()

  if (!endpoint || !p256dh || !auth) {
    throw createHttpError('Valid Web Push subscription is required', 400)
  }

  await User.updateMany(
    { _id: { $ne: req.user._id }, 'webPushSubscriptions.endpoint': endpoint },
    { $pull: { webPushSubscriptions: { endpoint } } }
  )

  await User.updateOne(
    { _id: req.user._id },
    { $pull: { webPushSubscriptions: { endpoint } } }
  )

  await User.updateOne(
    { _id: req.user._id },
    {
      $push: {
        webPushSubscriptions: {
          $each: [{ endpoint, keys: { p256dh, auth }, updatedAt: new Date() }],
          $slice: -5,
        },
      },
    }
  )

  return sendSuccess(res, {
    message: 'Web Push subscription registered successfully',
    data: { registered: true },
  })
})

export const getCustomerNotifications = asyncHandler(async (req, res) => {
  const userId = req.user._id
  const docs = await Notification.find({
    $or: [{ user: userId }, { targetType: 'all' }],
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean()

  const userIdStr = String(userId)
  const notifications = docs.map((doc) => {
    const isRead =
      doc.targetType === 'all'
        ? (doc.readBy || []).some((id) => String(id) === userIdStr)
        : Boolean(doc.isRead)

    return {
      id: doc._id,
      title: doc.title,
      body: doc.body,
      type: doc.type || 'system',
      imageUrl: doc.imageUrl || '',
      data: doc.data || {},
      isRead,
      createdAt: doc.createdAt,
    }
  })

  const unreadCount = notifications.filter((n) => !n.isRead).length

  return sendSuccess(res, {
    message: 'Notifications fetched successfully',
    data: {
      notifications,
      unreadCount,
    },
  })
})

export const markNotificationRead = asyncHandler(async (req, res) => {
  const { id } = req.params
  const userId = req.user._id

  const doc = await Notification.findOne({
    _id: id,
    $or: [{ user: userId }, { targetType: 'all' }],
  })

  if (!doc) {
    throw createHttpError('Notification not found', 404)
  }

  if (doc.targetType === 'all') {
    await Notification.updateOne(
      { _id: id },
      { $addToSet: { readBy: userId } }
    )
  } else if (!doc.isRead) {
    doc.isRead = true
    await doc.save()
  }

  return sendSuccess(res, {
    message: 'Notification marked as read',
    data: { id },
  })
})

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const userId = req.user._id

  await Promise.all([
    Notification.updateMany(
      { user: userId, isRead: false },
      { $set: { isRead: true } }
    ),
    Notification.updateMany(
      { targetType: 'all', readBy: { $ne: userId } },
      { $addToSet: { readBy: userId } }
    ),
  ])

  return sendSuccess(res, {
    message: 'All notifications marked as read',
    data: { updated: true },
  })
})

export const sendAdminNotification = asyncHandler(async (req, res) => {
  const title = String(req.body?.title || '').trim()
  const body = String(req.body?.body || '').trim()
  const typeRaw = String(req.body?.type || 'offer').trim().toLowerCase()
  const type = ['order', 'offer', 'promo', 'system'].includes(typeRaw) ? typeRaw : 'offer'
  const targetType = req.body?.targetType === 'user' ? 'user' : 'all'
  const userId = req.body?.userId ? String(req.body.userId).trim() : null
  const uploadedImage = req.file ? fileToBase64DataUrl(req.file) : ''
  const imageUrl = uploadedImage || String(req.body?.imageUrl || '').trim()

  if (!title || !body) {
    throw createHttpError('Notification title and message body are required', 400)
  }

  let parsedData = {}
  if (req.body?.data) {
    if (typeof req.body.data === 'string') {
      try {
        parsedData = JSON.parse(req.body.data)
      } catch {
        parsedData = {}
      }
    } else if (typeof req.body.data === 'object') {
      parsedData = req.body.data
    }
  }

  const publicBaseUrl = `${req.protocol}://${req.get('host')}`

  let notification
  if (targetType === 'user') {
    if (!userId) {
      throw createHttpError('Target customer is required for single-user notification', 400)
    }
    const customer = await User.findById(userId).select('_id role').lean()
    if (!customer) {
      throw createHttpError('Customer not found', 404)
    }
    notification = await notifyUser({
      userId,
      title,
      body,
      type,
      imageUrl,
      publicBaseUrl,
      data: parsedData,
      sentByAdmin: true,
    })
  } else {
    notification = await notifyAllCustomers({
      title,
      body,
      type,
      imageUrl,
      publicBaseUrl,
      data: parsedData,
      sentByAdmin: true,
    })
  }

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Notification sent successfully',
    data: { notification },
  })
})

export const deleteAdminNotification = asyncHandler(async (req, res) => {
  const deleted = await Notification.findByIdAndDelete(req.params.id).lean()
  if (!deleted) {
    throw createHttpError('Notification not found', 404)
  }
  return sendSuccess(res, {
    message: 'Notification deleted successfully',
    data: { id: req.params.id },
  })
})

export const getNotificationBanner = asyncHandler(async (req, res) => {
  const doc = await Notification.findById(req.params.id)
    .select('imageUrl')
    .lean()
  const raw = String(doc?.imageUrl || '').trim()
  if (!raw) {
    throw createHttpError('Banner image not found', 404)
  }
  if (/^https?:\/\//i.test(raw)) {
    return res.redirect(raw)
  }
  const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
  if (!match) {
    throw createHttpError('Invalid banner image format', 400)
  }
  const mime = match[1]
  const buffer = Buffer.from(match[2], 'base64')
  res.setHeader('Content-Type', mime)
  res.setHeader('Cache-Control', 'public, max-age=86400')
  return res.send(buffer)
})

export const getAdminNotifications = asyncHandler(async (req, res) => {
  const [notifications, registeredDevicesCount] = await Promise.all([
    Notification.find({ sentByAdmin: true })
      .populate('user', 'name email phone')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    User.countDocuments({
      role: 'customer',
      isActive: true,
      $or: [
        { 'fcmTokens.0': { $exists: true } },
        { 'webPushSubscriptions.0': { $exists: true } },
      ],
    }),
  ])

  return sendSuccess(res, {
    message: 'Admin notifications fetched successfully',
    data: {
      notifications,
      registeredDevicesCount,
    },
  })
})
