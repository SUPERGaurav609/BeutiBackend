import zlib from 'node:zlib'

export function gzipCompression(req, res, next) {
  const acceptEncoding = String(req.headers['accept-encoding'] || '')
  if (!acceptEncoding.includes('gzip')) {
    return next()
  }

  const originalJson = res.json.bind(res)
  res.json = (body) => {
    const jsonString = JSON.stringify(body)
    if (jsonString.length < 1024) {
      return originalJson(body)
    }

    zlib.gzip(
      Buffer.from(jsonString, 'utf8'),
      { level: zlib.constants.Z_BEST_SPEED },
      (err, compressed) => {
      if (err) {
        return originalJson(body)
      }
      res.setHeader('Content-Encoding', 'gzip')
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Vary', 'Accept-Encoding')
      res.setHeader('Content-Length', compressed.length)
      return res.status(res.statusCode || 200).send(compressed)
    })
    return res
  }

  return next()
}
