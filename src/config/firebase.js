import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app'
import { getMessaging } from 'firebase-admin/messaging'
import { env } from './env.js'

let firebaseApp = null
let initAttempted = false

export function getFirebaseAdmin() {
  if (firebaseApp) return firebaseApp
  if (initAttempted) return null
  initAttempted = true

  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
    console.warn('[Firebase] Credentials missing in .env; push notifications disabled.')
    return null
  }

  try {
    firebaseApp =
      getApps().length > 0
        ? getApp()
        : initializeApp({
            credential: cert({
              projectId: env.FIREBASE_PROJECT_ID,
              clientEmail: env.FIREBASE_CLIENT_EMAIL,
              privateKey: env.FIREBASE_PRIVATE_KEY,
            }),
          })
    console.log(`[Firebase] Admin SDK initialized for project: ${env.FIREBASE_PROJECT_ID}`)
    return firebaseApp
  } catch (err) {
    console.error('[Firebase] Failed to initialize Admin SDK:', err.message)
    return null
  }
}

export function getFirebaseMessaging() {
  const app = getFirebaseAdmin()
  return app ? getMessaging(app) : null
}
