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
    trackingId: { type: String, default: '', trim: true },
    courier: { type: String, default: 'Pending Assign', trim: true },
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

export default mongoose.model('Order', orderSchema)
