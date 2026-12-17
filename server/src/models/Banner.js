import mongoose from 'mongoose';

const BannerSchema = new mongoose.Schema({
  id: { type: String, unique: true, sparse: true, index: true },
  hotel_id: { type: String, required: false, default: null, index: true },
  banner_type: { type: String, enum: ['hotel', 'food'], default: 'hotel', index: true },
  scope: { type: String, enum: ['hotel', 'global'], default: 'hotel', index: true },
  title: { type: String, default: '', trim: true },
  subtitle: { type: String, default: '', trim: true },
  offer_text: { type: String, default: '', trim: true },
  cta_label: { type: String, default: '', trim: true },
  image_url: { type: String, required: true },
  image_public_id: { type: String },
  sort_order: { type: Number, default: 0 },
  is_active: { type: Boolean, default: true },
  is_published: { type: Boolean, default: true },
  offer_badge_enabled: { type: Boolean, default: false },
  offer_badge_text: { type: String, default: '', trim: true },
  offer_badge_color: { type: String, default: '#FF6A00', trim: true },
  discount_enabled: { type: Boolean, default: false },
  discount_percentage: { type: Number, default: 0, min: 0, max: 90 },
  eligible_room_ids: { type: [String], default: [] },
  eligible_food_ids: { type: [String], default: [] },
  offer_valid_from: { type: Date, default: null },
  offer_valid_until: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

export const Banner = mongoose.models.Banner || mongoose.model('Banner', BannerSchema);

