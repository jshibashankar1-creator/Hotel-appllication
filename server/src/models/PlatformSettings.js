import mongoose from 'mongoose';

const PlatformSettingsSchema = new mongoose.Schema({
  commission_rate: { type: Number, default: 15 },
  cancel_fee_pct: { type: Number, default: 10 },
  app_mode: { type: String, enum: ['live', 'maintenance'], default: 'live' },
  payment_mode: { type: String, enum: ['production', 'test'], default: 'production' },
  support_email: { type: String, default: 'support@hotelhub.com' },
  support_phone: { type: String, default: '+91 98000 12345' },
  home_hero_bg_image: { type: String, default: null },
  home_hero_bg_public_id: { type: String, default: null },
  home_hero_bg_enabled: { type: Boolean, default: true },
  home_hero_bg_position_x: { type: Number, default: 50, min: 0, max: 100 },
  home_hero_bg_position_y: { type: Number, default: 50, min: 0, max: 100 },
  home_hero_bg_size: { type: String, enum: ['cover', 'contain'], default: 'cover' },
  home_hero_bg_overlay_opacity: { type: Number, default: 0.35, min: 0, max: 1 },
  home_hero_bg_updated_at: { type: Date, default: null },
  home_hero_dark_bg_image: { type: String, default: null },
  home_hero_dark_bg_public_id: { type: String, default: null },
  home_hero_dark_bg_enabled: { type: Boolean, default: true },
  home_hero_dark_bg_position_x: { type: Number, default: 50, min: 0, max: 100 },
  home_hero_dark_bg_position_y: { type: Number, default: 50, min: 0, max: 100 },
  home_hero_dark_bg_size: { type: String, enum: ['cover', 'contain'], default: 'cover' },
  home_hero_dark_bg_overlay_opacity: { type: Number, default: 0.45, min: 0, max: 1 },
  home_hero_dark_bg_updated_at: { type: Date, default: null }
}, { timestamps: true });

export const PlatformSettings = mongoose.models.PlatformSettings || mongoose.model('PlatformSettings', PlatformSettingsSchema);
