import mongoose from 'mongoose';

const PaymentSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  transaction_id: { type: String },
  razorpay_order_id: { type: String, default: null, index: true },
  razorpay_payment_id: { type: String, default: null },
  booking_id: { type: String, default: '', index: true },
  booking_code: { type: String, default: '' },
  customer_id: { type: String, required: true },
  customer_name: { type: String, required: true },
  hotel_id: { type: String, default: null },
  hotel_name: { type: String, default: '' },
  room_id: { type: String, default: null },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'INR' },
  payment_method: { type: String, default: 'Razorpay' },
  gateway_reference: { type: String, default: '' },
  status: { type: String, enum: ['created', 'successful', 'pending', 'failed', 'refunded'], default: 'successful' },
  created_at: { type: Date, default: Date.now }
}, { timestamps: true });

// Unique only when transaction_id is a non-empty string (allows pending / Pay-at-Hotel records without transaction_id)
PaymentSchema.index(
  { transaction_id: 1 },
  { unique: true, partialFilterExpression: { transaction_id: { $type: 'string' } } }
);

export const Payment = mongoose.models.Payment || mongoose.model('Payment', PaymentSchema);
