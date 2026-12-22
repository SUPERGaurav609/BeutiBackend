const cache = new Map()
const DEFAULT_TTL_MS = 30 * 60 * 1000

export function getCachedStoreData(key) {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    cache.delete(key)
    return null
  }
  return entry.value
}

export function setCachedStoreData(key, value, ttlMs = DEFAULT_TTL_MS) {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  })
}

export function invalidateStoreCache() {
  cache.clear()
}
