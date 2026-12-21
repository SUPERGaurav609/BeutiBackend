import mongoose from 'mongoose'

const paymentSchema = new mongoose.Schema(
  {
    txnId: { type: String, required: true, unique: true, trim: true },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    orderNumber: { type: String, required: true, trim: true },
    customerName: { type: String, required: true, trim: true },
    method: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['Success', 'Pending', 'Failed'],
      default: 'Pending',
      index: true,
    },
  },
  { timestamps: true, versionKey: false }
)

export default mongoose.model('Payment', paymentSchema)
