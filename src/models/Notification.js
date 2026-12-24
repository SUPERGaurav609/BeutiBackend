import mongoose from 'mongoose'

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    targetType: {
      type: String,
      enum: ['user', 'all'],
      default: 'user',
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: 160,
    },
    body: {
      type: String,
      required: [true, 'Notification body is required'],
      trim: true,
      maxlength: 500,
    },
    type: {
      type: String,
      enum: ['order', 'offer', 'promo', 'system'],
      default: 'system',
      index: true,
    },
    imageUrl: {
      type: String,
      default: '',
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readBy: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    sentByAdmin: {
      type: Boolean,
      default: false,
    },
    fcmStats: {
      totalTokens: { type: Number, default: 0 },
      successCount: { type: Number, default: 0 },
      failureCount: { type: Number, default: 0 },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

notificationSchema.index({ user: 1, createdAt: -1 })
notificationSchema.index({ targetType: 1, createdAt: -1 })

const Notification = mongoose.model('Notification', notificationSchema)

export default Notification
