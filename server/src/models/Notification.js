import mongoose from 'mongoose';

const NotificationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  user_id: { type: String, required: true, index: true },
  role: { type: String, default: 'customer', index: true },
  title: { type: String, required: true, trim: true },
  body: { type: String, required: true, trim: true },
  type: { type: String, required: true, index: true },
  category: {
    type: String,
    enum: ['booking', 'food', 'payment', 'refund', 'support', 'admin', 'system'],
    default: 'system',
    index: true,
  },
  channel: { type: String, default: 'default' },
  entity_type: { type: String, default: null },
  entity_id: { type: String, default: null },
  hotel_id: { type: String, default: null },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  dedupe_key: { type: String, default: undefined },
  is_read: { type: Boolean, default: false, index: true },
  read_at: { type: Date, default: null },
  push_sent: { type: Boolean, default: false },
  push_error: { type: String, default: null },
  created_at: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

NotificationSchema.index({ dedupe_key: 1 }, { unique: true, sparse: true });
NotificationSchema.index({ user_id: 1, created_at: -1 });

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', NotificationSchema);
