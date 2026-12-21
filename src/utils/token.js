import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'

export function signAuthToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  )
}
