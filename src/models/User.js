import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'

const addressSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, default: 'Home' },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    line1: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pincode: { type: String, required: true, trim: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
)

const wishlistItemSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    size: { type: String, trim: true, default: '' },
    price: { type: Number, required: true, min: 0 },
    originalPrice: { type: Number, min: 0, default: 0 },
    image: { type: String, default: '' },
  },
  { _id: false }
)

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    avatar: {
      type: String,
      default: '',
    },
    skinType: {
      type: String,
      trim: true,
      default: 'Combination & Sensitive',
    },
    rewardPoints: {
      type: Number,
      default: 0,
      min: 0,
    },
    addresses: {
      type: [addressSchema],
      default: [],
    },
    wishlist: {
      type: [wishlistItemSchema],
      default: [],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false,
    },
    role: {
      type: String,
      enum: ['admin', 'customer'],
      default: 'customer',
      index: true,
    },
    source: {
      type: String,
      enum: ['web', 'app'],
      default: 'web',
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    fcmTokens: {
      type: [
        {
          token: { type: String, required: true, trim: true },
          platform: { type: String, enum: ['android', 'ios', 'web'], default: 'android' },
          updatedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    webPushSubscriptions: {
      type: [
        {
          endpoint: { type: String, required: true, trim: true },
          keys: {
            p256dh: { type: String, required: true },
            auth: { type: String, required: true },
          },
          updatedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next()
  this.password = await bcrypt.hash(this.password, 10)
  if (!this.isNew) {
    this.passwordChangedAt = new Date()
  }
  return next()
})

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password)
}

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    phone: this.phone,
    avatar: this.avatar || '',
    skinType: this.skinType || 'Combination & Sensitive',
    rewardPoints: this.rewardPoints || 0,
    addresses: this.addresses || [],
    wishlist: this.wishlist || [],
    role: this.role,
    source: this.source || 'web',
    isActive: this.isActive,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
  }
}

const User = mongoose.model('User', userSchema)

export default User
