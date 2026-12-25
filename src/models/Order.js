import mongoose from 'mongoose'

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, trim: true },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    customerName: { type: String, required: true, trim: true },
    itemsCount: { type: Number, default: 1, min: 1 },
    amount: { type: Number, required: true, min: 0 },
    shippingFee: { type: Number, default: 0, min: 0 },
    paymentMethod: { type: String, default: 'Online', trim: true },
    trackingId: { type: String, default: '', trim: true },
    courier: { type: String, default: 'Pending Assign', trim: true },
    address: {
      name: { type: String, default: '', trim: true },
      line: { type: String, default: '', trim: true },
      city: { type: String, default: '', trim: true },
      phone: { type: String, default: '', trim: true },
    },
    items: [
      {
        productId: { type: String, default: '' },
        name: { type: String, default: '' },
        size: { type: String, default: '' },
        qty: { type: Number, default: 1, min: 1 },
        price: { type: Number, default: 0, min: 0 },
        image: { type: String, default: '' },
      },
    ],
    timeline: [
      {
        label: { type: String, default: '' },
        date: { type: String, default: '' },
        done: { type: Boolean, default: false },
      },
    ],
    status: {
      type: String,
      enum: [
        'Pending',
        'Processing',
        'Shipped',
        'Out for Delivery',
        'Delivered',
        'Cancelled',
      ],
      default: 'Pending',
      index: true,
    },
  },
  { timestamps: true, versionKey: false }
)

orderSchema.index({ customer: 1, createdAt: -1 })
orderSchema.index({ createdAt: -1 })

export default mongoose.model('Order', orderSchema)
