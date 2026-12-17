import { Router } from 'express';
import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { Banner } from '../models/Banner.js';
import { isOfferCurrentlyValid, clampDiscountPercentage } from '../utils/discountEngine.js';

function formatBannerOfferFields(b) {
  const hasDiscount = b?.discount_enabled === true && clampDiscountPercentage(b?.discount_percentage) > 0;
  const offerValid = hasDiscount ? isOfferCurrentlyValid(b) : true;
  return {
    offer_badge_enabled: Boolean(b?.offer_badge_enabled) && offerValid,
    offer_badge_text: offerValid ? (b?.offer_badge_text || '') : '',
    offer_badge_color: b?.offer_badge_color || '#FF6A00',
    discount_enabled: Boolean(b?.discount_enabled) && offerValid,
    discount_percentage: offerValid ? clampDiscountPercentage(b?.discount_percentage) : 0,
    eligible_room_ids: Array.isArray(b?.eligible_room_ids) ? b.eligible_room_ids : [],
    offer_valid_from: b?.offer_valid_from || null,
    offer_valid_until: b?.offer_valid_until || null,
  };
}

const router = Router();

// GET /api/banners (Public endpoint for Customer App & Web discovery)
router.get('/', async (req, res) => {
  const { hotel_id } = req.query;

  // Merge MongoDB hotel banners with local db banners when MongoDB is connected
  let mongoHotelBanners = [];
  if (mongoose.connection.readyState === 1) {
    try {
      const query = {
        $or: [{ banner_type: 'hotel' }, { banner_type: { $exists: false } }]
      };
      if (hotel_id) query.hotel_id = hotel_id;
      mongoHotelBanners = await Banner.find(query).lean();
    } catch (err) {
      console.warn('[Banners] MongoDB read fallback:', err.message);
    }
  }

  // When hotel_id is provided, return active banners for that hotel,
  // or fall back to that hotel's own cover image (clearly marked fallback: true)
  if (hotel_id) {
    const localHotelBanners = typeof db.getBannersByHotel === 'function'
      ? db.getBannersByHotel(hotel_id)
      : [];
    const map = new Map();
    localHotelBanners.forEach(b => map.set(b.id, b));
    mongoHotelBanners.forEach(mb => {
      const id = mb.id || String(mb._id);
      map.set(id, { ...mb, id });
    });

    const hotel = typeof db.getHotelById === 'function' ? db.getHotelById(hotel_id) : null;
    const activeMerged = Array.from(map.values())
      .filter(b => b && b.is_active !== false && (b.image_url || b.cover_image || (hotel && hotel.cover_image)))
      .sort((a, b) => {
        const orderDiff = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
        if (orderDiff !== 0) return orderDiff;
        return new Date(a.created_at || 0) - new Date(b.created_at || 0);
      })
      .map(b => {
        const finalImage = b.image_url || b.cover_image || (hotel ? hotel.cover_image : null);
        return {
          ...b,
          hotel_id: b.hotel_id || (hotel ? hotel.id : hotel_id),
          image_url: finalImage,
          cover_image: finalImage,
          ...formatBannerOfferFields(b),
          hotel: hotel || null,
          fallback: false
        };
      });

    let banners = activeMerged;
    if (banners.length === 0 && hotel && hotel.cover_image) {
      banners = [{
        id: `BNR-${hotel.id}`,
        hotel_id: hotel.id,
        title: hotel.name,
        image_url: hotel.cover_image,
        cover_image: hotel.cover_image,
        offer_badge_enabled: false,
        offer_badge_text: '',
        offer_badge_color: '#FF6A00',
        sort_order: 0,
        is_active: true,
        created_at: hotel.created_at || new Date().toISOString(),
        updated_at: hotel.updated_at || new Date().toISOString(),
        hotel,
        fallback: true
      }];
    }

    const isFallback = banners.length > 0 && banners[0].fallback === true;
    return res.json({
      success: true,
      count: banners.length,
      banners: banners,
      fallback: isFallback
    });
  }

  // When hotel_id is NOT provided (Customer Discovery carousel across hotels):
  const localBanners = typeof db.getBanners === 'function' ? db.getBanners() : (db.data.banners || []);
  const bannerMap = new Map();
  localBanners.forEach(b => bannerMap.set(b.id, b));
  mongoHotelBanners.forEach(mb => {
    const id = mb.id || String(mb._id);
    bannerMap.set(id, { ...mb, id });
  });
  const allBanners = Array.from(bannerMap.values());
  const activeBanners = allBanners.filter(b => b.is_active !== false);
  const activeHotels = typeof db.getHotels === 'function'
    ? db.getHotels().filter(h => h.status === 'active' && h.cover_image)
    : [];

  const combinedBanners = [];
  const coveredHotelIds = new Set();

  // First, add all active promotional banners
  activeBanners.forEach(b => {
    const hotel = b.hotel_id ? db.getHotelById(b.hotel_id) : null;
    const finalImage = b.image_url || b.cover_image || (hotel ? hotel.cover_image : null);
    if (finalImage) {
      if (b.hotel_id) coveredHotelIds.add(b.hotel_id);
      combinedBanners.push({
        ...b,
        hotel_id: b.hotel_id || (hotel ? hotel.id : null),
        image_url: finalImage,
        cover_image: finalImage,
        ...formatBannerOfferFields(b),
        hotel: hotel || null,
        fallback: false
      });
    }
  });

  // For any active hotel that doesn't have an active promotional banner, include its cover photo as fallback
  activeHotels.forEach((h, idx) => {
    if (!coveredHotelIds.has(h.id)) {
      combinedBanners.push({
        id: `BNR-${h.id}`,
        hotel_id: h.id,
        title: h.name,
        image_url: h.cover_image,
        cover_image: h.cover_image,
        offer_badge_enabled: false,
        offer_badge_text: '',
        offer_badge_color: '#FF6A00',
        sort_order: 100 + idx,
        is_active: true,
        created_at: h.created_at || new Date().toISOString(),
        updated_at: h.updated_at || new Date().toISOString(),
        hotel: h,
        fallback: true
      });
    }
  });

  // Sort by sort_order ascending, then created_at
  combinedBanners.sort((a, b) => {
    const orderDiff = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
    if (orderDiff !== 0) return orderDiff;
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });

  const hasCustomBanners = activeBanners.length > 0;
  return res.json({
    success: true,
    count: combinedBanners.length,
    banners: combinedBanners,
    fallback: !hasCustomBanners
  });
});

export default router;
