import mongoose from 'mongoose'

const complaintSchema = new mongoose.Schema(
  {
    ticketId: { type: String, required: true, unique: true, trim: true },
    type: {
      type: String,
      enum: ['Complaint', 'Enquiry'],
      default: 'Complaint',
      index: true,
    },
    customerName: { type: String, required: true, trim: true },
    email: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    orderNumber: { type: String, default: 'General Enquiry', trim: true },
    subject: { type: String, required: true, trim: true },
    message: { type: String, default: '', trim: true },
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
