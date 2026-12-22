import mongoose from 'mongoose'

const refundSchema = new mongoose.Schema(
  {
    requestId: { type: String, required: true, unique: true, trim: true },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    orderNumber: { type: String, required: true, trim: true },
    customerName: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['Refund', 'Cancellation', 'Return'],
      default: 'Refund',
    },
    reason: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
      index: true,
    },
  },
  { timestamps: true, versionKey: false }
)

export default mongoose.model('Refund', refundSchema)
