import mongoose from 'mongoose'

const productSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    brand: { type: String, default: 'Outline Belle', trim: true },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
      index: true,
    },
    mrp: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 1 },
    stock: { type: Number, default: 0, min: 0 },
    soldCount: { type: Number, default: 0, min: 0 },
    netQuantity: { type: String, required: true, trim: true, default: '30 ml' },
    skinType: {
      type: String,
      enum: [
        'All Skin Types',
        'Oily & Acne-Prone',
        'Dry & Dehydrated',
        'Combination',
        'Sensitive',
      ],
      default: 'All Skin Types',
    },
    concerns: { type: [String], default: [] },
    keyIngredients: { type: [String], default: [] },
    benefits: { type: [String], default: [] },
    description: { type: String, default: '', trim: true },
    howToUse: { type: String, default: '', trim: true },
    shelfLife: { type: String, default: '24 Months', trim: true },
    isDermatologicallyTested: { type: Boolean, default: true },
    isParabenFree: { type: Boolean, default: true },
    isCrueltyFree: { type: Boolean, default: true },
    isBestSeller: { type: Boolean, default: false, index: true },
    shippingType: { type: String, enum: ['free', 'paid'], default: 'free' },
    shippingCharge: { type: Number, default: 0, min: 0 },
    images: { type: [String], default: [] },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  },
  { timestamps: true, versionKey: false }
)

productSchema.index({ createdAt: -1 })
productSchema.index({ status: 1, isBestSeller: 1, createdAt: -1 })

export default mongoose.model('Product', productSchema)
