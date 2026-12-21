import mongoose from 'mongoose'

const complaintSchema = new mongoose.Schema(
  {
    ticketId: { type: String, required: true, unique: true, trim: true },
    customerName: { type: String, required: true, trim: true },
    orderNumber: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['Open', 'In Progress', 'Resolved'],
      default: 'Open',
      index: true,
    },
  },
  { timestamps: true, versionKey: false }
)

export default mongoose.model('Complaint', complaintSchema)
