import { getFirebaseMessaging } from '../config/firebase.js'
import Notification from '../models/Notification.js'
import User from '../models/User.js'

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
])

function stringifyData(data = {}) {
  const result = {}
  for (const [k, v] of Object.entries(data || {})) {
    if (v !== undefined && v !== null) {
      result[String(k)] = String(v)
    }
  }
  return result
}

async function sendMulticastTokens(
  tokens,
  { title, body, type = 'system', imageUrl = '', data = {} }
) {
  const messaging = getFirebaseMessaging()
  const uniqueTokens = [...new Set(tokens.filter(Boolean))]
  if (!messaging || uniqueTokens.length === 0) {
    return { totalTokens: uniqueTokens.length, successCount: 0, failureCount: 0 }
  }

  let successCount = 0
  let failureCount = 0
  const invalidTokens = []
  const remoteImageUrl = /^https?:\/\//i.test(String(imageUrl || '').trim())
    ? String(imageUrl).trim()
    : undefined
  const payloadData = stringifyData({
    ...data,
    type,
    ...(remoteImageUrl ? { imageUrl: remoteImageUrl } : {}),
  })

  for (let i = 0; i < uniqueTokens.length; i += 500) {
    const batch = uniqueTokens.slice(i, i + 500)
    try {
      const response = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: {
          title,
          body,
          ...(remoteImageUrl ? { imageUrl: remoteImageUrl } : {}),
        },
        data: payloadData,
        android: {
          priority: 'high',
          notification: {
            channelId: 'outline_belle_high_importance',
            sound: 'default',
            ...(remoteImageUrl ? { imageUrl: remoteImageUrl } : {}),
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              ...(remoteImageUrl ? { 'mutable-content': 1 } : {}),
            },
          },
          ...(remoteImageUrl ? { fcmOptions: { imageUrl: remoteImageUrl } } : {}),
        },
      })

      successCount += response.successCount
      failureCount += response.failureCount

      response.responses.forEach((resp, idx) => {
        if (!resp.success && resp.error && INVALID_TOKEN_CODES.has(resp.error.code)) {
          invalidTokens.push(batch[idx])
        }
      })
    } catch (err) {
      console.error('[FCM] Multicast send failed:', err.message)
      failureCount += batch.length
    }
  }

  if (invalidTokens.length > 0) {
    await User.updateMany(
      { 'fcmTokens.token': { $in: invalidTokens } },
      { $pull: { fcmTokens: { token: { $in: invalidTokens } } } }
    ).catch(() => {})
  }

  return { totalTokens: uniqueTokens.length, successCount, failureCount }
}

/**
 * Persist an in-app notification for a single customer and send a live FCM push.
 */
export async function notifyUser({
  userId,
  title,
  body,
  type = 'order',
  imageUrl = '',
  data = {},
  sentByAdmin = false,
}) {
  if (!userId) return null

  const user = await User.findById(userId).select('fcmTokens').lean()
  const tokens = (user?.fcmTokens || []).map((t) => t.token).filter(Boolean)

  const fcmStats = await sendMulticastTokens(tokens, {
    title,
    body,
    type,
    imageUrl,
    data,
  })

  const notification = await Notification.create({
    user: userId,
    targetType: 'user',
    title,
    body,
    type,
    imageUrl: String(imageUrl || '').trim(),
    data,
    sentByAdmin,
    fcmStats,
  })

  return notification
}

/**
 * Broadcast a notification to all active customers and send live FCM pushes.
 */
export async function notifyAllCustomers({
  title,
  body,
  type = 'offer',
  imageUrl = '',
  data = {},
  sentByAdmin = true,
}) {
  const users = await User.find({
    role: 'customer',
    isActive: true,
    'fcmTokens.0': { $exists: true },
  })
    .select('fcmTokens')
    .lean()

  const tokens = users.flatMap((u) => (u.fcmTokens || []).map((t) => t.token)).filter(Boolean)
  const fcmStats = await sendMulticastTokens(tokens, {
    title,
    body,
    type,
    imageUrl,
    data,
  })

  const notification = await Notification.create({
    user: null,
    targetType: 'all',
    title,
    body,
    type,
    imageUrl: String(imageUrl || '').trim(),
    data,
    sentByAdmin,
    fcmStats,
  })

  return notification
}
