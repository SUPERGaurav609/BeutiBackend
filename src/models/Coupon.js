import mongoose from 'mongoose'

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    discount: { type: String, required: true, trim: true },
    usedCount: { type: Number, default: 0, min: 0 },
    usageLimit: { type: Number, default: 250, min: 1 },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  },
  { timestamps: true, versionKey: false }
)

export default mongoose.model('Coupon', couponSchema)
