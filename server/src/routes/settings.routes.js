import { Router } from 'express';
import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { PlatformSettings } from '../models/PlatformSettings.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function formatHeroResponse(source = {}) {
  const imageUrl = source.home_hero_bg_image ?? source.image_url ?? null;
  const darkImageUrl = source.home_hero_dark_bg_image ?? null;
  const darkHero = {
    image_url: darkImageUrl,
    hero_image: darkImageUrl,
    public_id: source.home_hero_dark_bg_public_id ?? null,
    enabled: source.home_hero_dark_bg_enabled !== undefined ? Boolean(source.home_hero_dark_bg_enabled) : true,
    position_x: clampNumber(source.home_hero_dark_bg_position_x, 0, 100, 50),
    position_y: clampNumber(source.home_hero_dark_bg_position_y, 0, 100, 50),
    background_size: source.home_hero_dark_bg_size === 'contain' ? 'contain' : 'cover',
    overlay_opacity: clampNumber(source.home_hero_dark_bg_overlay_opacity, 0, 1, 0.45),
    updated_at: source.home_hero_dark_bg_updated_at ?? null
  };
  return {
    image_url: imageUrl,
    hero_image: imageUrl,
    lightBackgroundImage: imageUrl,
    darkBackgroundImage: darkImageUrl,
    public_id: source.home_hero_bg_public_id ?? source.public_id ?? null,
    enabled: source.home_hero_bg_enabled !== undefined
      ? Boolean(source.home_hero_bg_enabled)
      : (source.enabled !== undefined ? Boolean(source.enabled) : true),
    position_x: clampNumber(source.home_hero_bg_position_x ?? source.position_x, 0, 100, 50),
    position_y: clampNumber(source.home_hero_bg_position_y ?? source.position_y, 0, 100, 50),
    background_size: (source.home_hero_bg_size ?? source.background_size) === 'contain' ? 'contain' : 'cover',
    overlay_opacity: clampNumber(source.home_hero_bg_overlay_opacity ?? source.overlay_opacity, 0, 1, 0.35),
    updated_at: source.home_hero_bg_updated_at ?? source.updated_at ?? null,
    dark_hero: darkHero,
  };
}

function formatDarkHeroResponse(source = {}) {
  const imageUrl = source.home_hero_dark_bg_image ?? source.image_url ?? null;
  return {
    image_url: imageUrl,
    hero_image: imageUrl,
    darkBackgroundImage: imageUrl,
    public_id: source.home_hero_dark_bg_public_id ?? source.public_id ?? null,
    enabled: source.home_hero_dark_bg_enabled !== undefined
      ? Boolean(source.home_hero_dark_bg_enabled)
      : (source.enabled !== undefined ? Boolean(source.enabled) : true),
    position_x: clampNumber(source.home_hero_dark_bg_position_x ?? source.position_x, 0, 100, 50),
    position_y: clampNumber(source.home_hero_dark_bg_position_y ?? source.position_y, 0, 100, 50),
    background_size: (source.home_hero_dark_bg_size ?? source.background_size) === 'contain' ? 'contain' : 'cover',
    overlay_opacity: clampNumber(source.home_hero_dark_bg_overlay_opacity ?? source.overlay_opacity, 0, 1, 0.45),
    updated_at: source.home_hero_dark_bg_updated_at ?? source.updated_at ?? null
  };
}

// GET /api/settings
router.get('/', (req, res) => {
  const settings = db.getSettings();
  return res.json({ success: true, settings });
});

// GET /api/settings/home-hero (Public endpoint for Customer App & Web discovery)
router.get('/home-hero', async (req, res) => {
  const localHero = db.getHomeHero();
  try {
    if (mongoose.connection.readyState === 1) {
      const mongoDoc = await PlatformSettings.findOne().lean();
      if (mongoDoc && (mongoDoc.home_hero_bg_image !== undefined || mongoDoc.home_hero_bg_updated_at)) {
        const mongoTime = mongoDoc.home_hero_bg_updated_at ? new Date(mongoDoc.home_hero_bg_updated_at).getTime() : 0;
        const localTime = localHero.updated_at ? new Date(localHero.updated_at).getTime() : 0;
        // Prefer MongoDB doc unless local db has a strictly newer update (e.g. direct upload before sync)
        if (mongoTime >= localTime) {
          return res.json({
            success: true,
            ...formatHeroResponse(mongoDoc)
          });
        }
      }
    }
  } catch (err) {
    console.warn('[Settings] MongoDB read fallback to local db:', err.message);
  }

  return res.json({
    success: true,
    ...formatHeroResponse({
      ...db.getSettings(),
      ...localHero,
    })
  });
});

// GET /api/settings/home-hero-dark (Public endpoint for Dark Mode Home Hero background)
router.get('/home-hero-dark', async (req, res) => {
  const localDarkHero = db.getDarkHomeHero();
  try {
    if (mongoose.connection.readyState === 1) {
      const mongoDoc = await PlatformSettings.findOne().lean();
      if (mongoDoc && (mongoDoc.home_hero_dark_bg_image !== undefined || mongoDoc.home_hero_dark_bg_updated_at)) {
        const mongoTime = mongoDoc.home_hero_dark_bg_updated_at ? new Date(mongoDoc.home_hero_dark_bg_updated_at).getTime() : 0;
        const localTime = localDarkHero.updated_at ? new Date(localDarkHero.updated_at).getTime() : 0;
        if (mongoTime >= localTime) {
          return res.json({
            success: true,
            ...formatDarkHeroResponse(mongoDoc)
          });
        }
      }
    }
  } catch (err) {
    console.warn('[Settings] MongoDB dark hero read fallback:', err.message);
  }

  return res.json({
    success: true,
    ...formatDarkHeroResponse(localDarkHero)
  });
});

// PUT /api/settings/home-hero-dark (Super Admin only: Update Dark Mode home hero background)
router.put('/home-hero-dark', authenticate, requireRole('super_admin'), async (req, res) => {
  const {
    image_url,
    public_id,
    enabled,
    position_x,
    position_y,
    background_size,
    overlay_opacity
  } = req.body || {};

  const currentHero = db.getDarkHomeHero();
  const nextImageUrl = image_url !== undefined ? (image_url ? String(image_url).trim() : null) : currentHero.image_url;
  const nextPublicId = public_id !== undefined ? (public_id || null) : currentHero.public_id;
  const nextEnabled = enabled !== undefined ? Boolean(enabled) : currentHero.enabled;
  const nextPosX = clampNumber(position_x, 0, 100, currentHero.position_x);
  const nextPosY = clampNumber(position_y, 0, 100, currentHero.position_y);
  const nextBgSize = background_size !== undefined
    ? (background_size === 'contain' ? 'contain' : 'cover')
    : currentHero.background_size;
  const nextOverlayOpacity = clampNumber(overlay_opacity, 0, 1, currentHero.overlay_opacity);

  if (nextImageUrl && !/^https?:\/\/|^\//i.test(nextImageUrl)) {
    return res.status(400).json({ success: false, message: 'Invalid dark hero image URL.' });
  }

  const updatedSettings = db.setDarkHomeHero({
    image_url: nextImageUrl,
    public_id: nextPublicId,
    enabled: nextEnabled,
    position_x: nextPosX,
    position_y: nextPosY,
    background_size: nextBgSize,
    overlay_opacity: nextOverlayOpacity
  });

  if (mongoose.connection.readyState === 1) {
    try {
      await PlatformSettings.findOneAndUpdate(
        {},
        {
          $set: {
            home_hero_dark_bg_image: nextImageUrl,
            home_hero_dark_bg_public_id: nextPublicId,
            home_hero_dark_bg_enabled: nextEnabled,
            home_hero_dark_bg_position_x: nextPosX,
            home_hero_dark_bg_position_y: nextPosY,
            home_hero_dark_bg_size: nextBgSize,
            home_hero_dark_bg_overlay_opacity: nextOverlayOpacity,
            home_hero_dark_bg_updated_at: new Date()
          }
        },
        { upsert: true, new: true }
      );
    } catch (err) {
      console.warn('[Settings] MongoDB Dark Hero sync error:', err.message);
    }
  }

  db.addAuditLog({
    admin_id: req.user.id,
    admin_name: req.user.name,
    admin_role: req.user.role,
    action: 'DARK_HERO_IMAGE_UPDATED',
    resource: 'PlatformSettings',
    details: 'Updated Customer App Dark Mode Home hero background configuration.',
    ip_address: req.ip || '127.0.0.1'
  });

  const formatted = formatDarkHeroResponse(updatedSettings);
  return res.json({
    success: true,
    message: 'Dark Mode home hero background settings updated successfully.',
    ...formatted,
    settings: updatedSettings
  });
});

// DELETE /api/settings/home-hero-dark (Super Admin only: Reset Dark Mode home hero background to default moon image)
router.delete('/home-hero-dark', authenticate, requireRole('super_admin'), async (req, res) => {
  const updatedSettings = db.removeDarkHomeHero();

  if (mongoose.connection.readyState === 1) {
    try {
      await PlatformSettings.findOneAndUpdate(
        {},
        {
          $set: {
            home_hero_dark_bg_image: null,
            home_hero_dark_bg_public_id: null,
            home_hero_dark_bg_enabled: true,
            home_hero_dark_bg_position_x: 50,
            home_hero_dark_bg_position_y: 50,
            home_hero_dark_bg_size: 'cover',
            home_hero_dark_bg_overlay_opacity: 0.45,
            home_hero_dark_bg_updated_at: new Date()
          }
        },
        { upsert: true, new: true }
      );
    } catch (err) {
      console.warn('[Settings] MongoDB Dark Hero reset error:', err.message);
    }
  }

  db.addAuditLog({
    admin_id: req.user.id,
    admin_name: req.user.name,
    admin_role: req.user.role,
    action: 'DARK_HERO_IMAGE_RESET',
    resource: 'PlatformSettings',
    details: 'Reset Customer App Dark Mode Home hero background to default moonlit beach.',
    ip_address: req.ip || '127.0.0.1'
  });

  return res.json({
    success: true,
    message: 'Dark Mode home hero background reset to default.',
    ...formatDarkHeroResponse(updatedSettings),
    settings: updatedSettings
  });
});

// PUT /api/settings/home-hero (Super Admin only: Update or replace home hero background)
router.put('/home-hero', authenticate, requireRole('super_admin'), async (req, res) => {
  const {
    image_url,
    public_id,
    enabled,
    position_x,
    position_y,
    background_size,
    overlay_opacity
  } = req.body || {};

  const currentHero = db.getHomeHero();
  const nextImageUrl = image_url !== undefined ? (image_url ? String(image_url).trim() : null) : currentHero.image_url;
  const nextPublicId = public_id !== undefined ? (public_id || null) : currentHero.public_id;
  const nextEnabled = enabled !== undefined ? Boolean(enabled) : currentHero.enabled;
  const nextPosX = clampNumber(position_x, 0, 100, currentHero.position_x);
  const nextPosY = clampNumber(position_y, 0, 100, currentHero.position_y);
  const nextBgSize = background_size !== undefined
    ? (background_size === 'contain' ? 'contain' : 'cover')
    : currentHero.background_size;
  const nextOverlayOpacity = clampNumber(overlay_opacity, 0, 1, currentHero.overlay_opacity);

  if (nextImageUrl && !/^https?:\/\/|^\//i.test(nextImageUrl)) {
    return res.status(400).json({ success: false, message: 'Invalid hero image URL.' });
  }

  const updatedSettings = db.setHomeHero({
    image_url: nextImageUrl,
    public_id: nextPublicId,
    enabled: nextEnabled,
    position_x: nextPosX,
    position_y: nextPosY,
    background_size: nextBgSize,
    overlay_opacity: nextOverlayOpacity
  });

  if (mongoose.connection.readyState === 1) {
    try {
      await PlatformSettings.findOneAndUpdate(
        {},
        {
          $set: {
            home_hero_bg_image: nextImageUrl,
            home_hero_bg_public_id: nextPublicId,
            home_hero_bg_enabled: nextEnabled,
            home_hero_bg_position_x: nextPosX,
            home_hero_bg_position_y: nextPosY,
            home_hero_bg_size: nextBgSize,
            home_hero_bg_overlay_opacity: nextOverlayOpacity,
            home_hero_bg_updated_at: new Date()
          }
        },
        { upsert: true, new: true }
      );
    } catch (err) {
      console.warn('[Settings] MongoDB PlatformSettings sync error:', err.message);
    }
  }

  db.addAuditLog({
    admin_id: req.user.id,
    admin_name: req.user.name,
    admin_role: req.user.role,
    action: 'HERO_IMAGE_UPDATED',
    resource: 'PlatformSettings',
    details: 'Updated Customer App Home hero background configuration.',
    ip_address: req.ip || '127.0.0.1'
  });

  const formatted = formatHeroResponse(updatedSettings);
  return res.json({
    success: true,
    message: 'Home hero background settings updated successfully.',
    ...formatted,
    settings: updatedSettings
  });
});

// DELETE /api/settings/home-hero (Super Admin only: Reset home hero background to default)
router.delete('/home-hero', authenticate, requireRole('super_admin'), async (req, res) => {
  const updatedSettings = db.removeHomeHero();

  if (mongoose.connection.readyState === 1) {
    try {
      await PlatformSettings.findOneAndUpdate(
        {},
        {
          $set: {
            home_hero_bg_image: null,
            home_hero_bg_public_id: null,
            home_hero_bg_enabled: true,
            home_hero_bg_position_x: 50,
            home_hero_bg_position_y: 50,
            home_hero_bg_size: 'cover',
            home_hero_bg_overlay_opacity: 0.35,
            home_hero_bg_updated_at: new Date()
          }
        },
        { upsert: true, new: true }
      );
    } catch (err) {
      console.warn('[Settings] MongoDB PlatformSettings reset error:', err.message);
    }
  }

  db.addAuditLog({
    admin_id: req.user.id,
    admin_name: req.user.name,
    admin_role: req.user.role,
    action: 'HERO_IMAGE_REMOVED',
    resource: 'PlatformSettings',
    details: 'Reset Customer App Home hero background to default.',
    ip_address: req.ip || '127.0.0.1'
  });

  return res.json({
    success: true,
    message: 'Home hero background reset to default successfully.',
    ...formatHeroResponse(updatedSettings),
    settings: updatedSettings
  });
});

// PUT /api/settings (Super Admin & Admin configurations)
router.put('/', authenticate, requireRole('super_admin', 'admin'), (req, res) => {
  const {
    commission_rate,
    app_mode,
    payment_mode,
    cancellation_window_hours,
    cancel_fee_pct,
    support_email,
    support_phone,
    home_hero_bg_image,
    home_hero_dark_bg_image
  } = req.body;

  // Strict check: Only super_admin can set home_hero_bg_image or home_hero_dark_bg_image
  if ((home_hero_bg_image !== undefined || home_hero_dark_bg_image !== undefined) && req.user.role !== 'super_admin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Only Super Admin can modify the home hero background image.'
    });
  }

  const updatedSettings = db.transaction((data) => {
    if (commission_rate !== undefined) data.platform_settings.commission_rate = Number(commission_rate);
    if (app_mode !== undefined) data.platform_settings.app_mode = app_mode;
    if (payment_mode !== undefined) data.platform_settings.payment_mode = payment_mode;
    if (cancellation_window_hours !== undefined) data.platform_settings.cancellation_window_hours = Number(cancellation_window_hours);
    if (cancel_fee_pct !== undefined) data.platform_settings.cancel_fee_pct = Number(cancel_fee_pct);
    if (support_email !== undefined) data.platform_settings.support_email = support_email;
    if (support_phone !== undefined) data.platform_settings.support_phone = support_phone;
    if (home_hero_bg_image !== undefined && req.user.role === 'super_admin') {
      data.platform_settings.home_hero_bg_image = home_hero_bg_image;
      data.platform_settings.home_hero_bg_updated_at = new Date().toISOString();
    }
    data.platform_settings.updated_at = new Date().toISOString();
    return data.platform_settings;
  });

  db.addAuditLog({
    admin_id: req.user.id,
    admin_name: req.user.name,
    admin_role: req.user.role,
    action: 'SETTINGS_CHANGED',
    resource: 'PlatformSettings',
    details: 'Updated global platform configuration.',
    ip_address: req.ip || '127.0.0.1'
  });

  return res.json({ success: true, message: 'Platform settings saved.', settings: updatedSettings });
});

export default router;
