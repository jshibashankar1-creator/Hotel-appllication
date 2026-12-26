import mongoose from 'mongoose';

const DeviceTokenSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  user_id: { type: String, required: true, index: true },
  role: { type: String, default: 'customer', index: true },
  token: { type: String, required: true, unique: true, index: true },
  platform: { type: String, enum: ['android', 'ios', 'web'], default: 'android' },
  device_name: { type: String, default: '' },
  app_version: { type: String, default: '' },
  is_active: { type: Boolean, default: true, index: true },
  last_seen_at: { type: Date, default: Date.now },
  created_at: { type: Date, default: Date.now },
}, { timestamps: true });

DeviceTokenSchema.index({ user_id: 1, is_active: 1 });

export const DeviceToken =
  mongoose.models.DeviceToken || mongoose.model('DeviceToken', DeviceTokenSchema);
