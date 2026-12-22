import mongoose from 'mongoose'

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    slug: { type: String, required: true, trim: true, unique: true, lowercase: true },
    image: { type: String, default: '' },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  },
  { timestamps: true, versionKey: false }
)

categorySchema.index({ createdAt: 1 })
categorySchema.index({ status: 1, createdAt: 1 })

export default mongoose.model('Category', categorySchema)
