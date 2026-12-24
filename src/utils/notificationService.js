import * as webpush from 'web-push'
import { env } from '../config/env.js'
import { getFirebaseMessaging } from '../config/firebase.js'
import Notification from '../models/Notification.js'
import User from '../models/User.js'

let vapidConfigured = false
function ensureWebPushConfigured() {
  if (vapidConfigured) return true
  if (!env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) return false
  try {
    webpush.setVapidDetails(
      env.WEB_PUSH_SUBJECT || 'mailto:support@outlinebelle.com',
      env.WEB_PUSH_PUBLIC_KEY,
      env.WEB_PUSH_PRIVATE_KEY
    )
    vapidConfigured = true
    return true
  } catch (err) {
    console.error('[WebPush] Failed to set VAPID details:', err.message)
    return false
  }
}

async function sendWebPushToSubscriptions(
  subscriptions,
  { title, body, type = 'system', imageUrl = '', data = {} }
) {
  if (!ensureWebPushConfigured() || !Array.isArray(subscriptions) || subscriptions.length === 0) {
    return { totalTokens: 0, successCount: 0, failureCount: 0 }
  }

  const seenEndpoints = new Set()
  const uniqueSubs = subscriptions.filter((s) => {
    if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return false
    if (seenEndpoints.has(s.endpoint)) return false
    seenEndpoints.add(s.endpoint)
    return true
  })

  if (uniqueSubs.length === 0) {
    return { totalTokens: 0, successCount: 0, failureCount: 0 }
  }

  const remoteImageUrl = /^https?:\/\//i.test(String(imageUrl || '').trim())
    ? String(imageUrl).trim()
    : ''
  const payload = JSON.stringify({
    title,
    body,
    type,
    imageUrl: remoteImageUrl,
    data,
  })

  let successCount = 0
  let failureCount = 0
  const expiredEndpoints = []

  await Promise.all(
    uniqueSubs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          payload
        )
        successCount += 1
      } catch (err) {
        failureCount += 1
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredEndpoints.push(sub.endpoint)
        }
      }
    })
  )

  if (expiredEndpoints.length > 0) {
    await User.updateMany(
      { 'webPushSubscriptions.endpoint': { $in: expiredEndpoints } },
      { $pull: { webPushSubscriptions: { endpoint: { $in: expiredEndpoints } } } }
    ).catch(() => {})
  }

  return { totalTokens: uniqueSubs.length, successCount, failureCount }
}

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
        webpush: {
          headers: {
            Urgency: 'high',
          },
          notification: {
            title,
            body,
            icon: '/images/logo.png',
            badge: '/images/logo.png',
            ...(remoteImageUrl ? { image: remoteImageUrl } : {}),
          },
          fcmOptions: {
            link: 'https://beuti-website.vercel.app',
          },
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

function resolvePublicBannerUrl(imageUrl, notificationId, publicBaseUrl) {
  const trimmed = String(imageUrl || '').trim()
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (trimmed.startsWith('data:image/') && notificationId && publicBaseUrl) {
    const base = String(publicBaseUrl).replace(/\/+$/, '')
    return `${base}/api/store/notifications/${notificationId}/banner`
  }
  return ''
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
  publicBaseUrl = '',
  data = {},
  sentByAdmin = false,
}) {
  if (!userId) return null

  const notification = await Notification.create({
    user: userId,
    targetType: 'user',
    title,
    body,
    type,
    imageUrl: String(imageUrl || '').trim(),
    data,
    sentByAdmin,
  })

  const resolvedBannerUrl = resolvePublicBannerUrl(
    imageUrl,
    notification._id,
    publicBaseUrl
  )

  const user = await User.findById(userId)
    .select('fcmTokens webPushSubscriptions')
    .lean()
  const tokens = (user?.fcmTokens || []).map((t) => t.token).filter(Boolean)
  const webSubs = user?.webPushSubscriptions || []

  const [fcmRes, webRes] = await Promise.all([
    sendMulticastTokens(tokens, {
      title,
      body,
      type,
      imageUrl: resolvedBannerUrl,
      data,
    }),
    sendWebPushToSubscriptions(webSubs, {
      title,
      body,
      type,
      imageUrl: resolvedBannerUrl,
      data,
    }),
  ])

  const fcmStats = {
    totalTokens: fcmRes.totalTokens + webRes.totalTokens,
    successCount: fcmRes.successCount + webRes.successCount,
    failureCount: fcmRes.failureCount + webRes.failureCount,
  }

  notification.fcmStats = fcmStats
  await notification.save().catch(() => {})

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
  publicBaseUrl = '',
  data = {},
  sentByAdmin = true,
}) {
  const notification = await Notification.create({
    user: null,
    targetType: 'all',
    title,
    body,
    type,
    imageUrl: String(imageUrl || '').trim(),
    data,
    sentByAdmin,
  })

  const resolvedBannerUrl = resolvePublicBannerUrl(
    imageUrl,
    notification._id,
    publicBaseUrl
  )

  const users = await User.find({
    role: 'customer',
    isActive: true,
    $or: [
      { 'fcmTokens.0': { $exists: true } },
      { 'webPushSubscriptions.0': { $exists: true } },
    ],
  })
    .select('fcmTokens webPushSubscriptions')
    .lean()

  const tokens = users.flatMap((u) => (u.fcmTokens || []).map((t) => t.token)).filter(Boolean)
  const webSubs = users.flatMap((u) => u.webPushSubscriptions || [])

  const [fcmRes, webRes] = await Promise.all([
    sendMulticastTokens(tokens, {
      title,
      body,
      type,
      imageUrl: resolvedBannerUrl,
      data,
    }),
    sendWebPushToSubscriptions(webSubs, {
      title,
      body,
      type,
      imageUrl: resolvedBannerUrl,
      data,
    }),
  ])

  const fcmStats = {
    totalTokens: fcmRes.totalTokens + webRes.totalTokens,
    successCount: fcmRes.successCount + webRes.successCount,
    failureCount: fcmRes.failureCount + webRes.failureCount,
  }

  notification.fcmStats = fcmStats
  await notification.save().catch(() => {})

  return notification
}
