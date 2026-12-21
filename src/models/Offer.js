import mongoose from 'mongoose'

const offerSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    discount: { type: String, required: true, trim: true },
    validTill: { type: String, default: 'Jan 31, 2026', trim: true },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  },
  { timestamps: true, versionKey: false }
)

export default mongoose.model('Offer', offerSchema)
