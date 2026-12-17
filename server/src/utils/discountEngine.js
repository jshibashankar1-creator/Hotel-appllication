/**
 * Shared server-side discount calculation & offer validation engine.
 * All monetary rounding is performed in paise (integer) to avoid floating-point drift.
 */

export function parseValidityDate(value, isEndOfDay = false) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const suffix = isEndOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
    const d = new Date(`${raw}${suffix}`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function clampDiscountPercentage(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(90, Math.round(num * 100) / 100);
}

/**
 * Checks if a banner's percentage offer is currently active, enabled, and within its validity window.
 */
export function isOfferCurrentlyValid(banner, now = new Date()) {
  if (!banner) return false;
  if (banner.is_active === false || banner.isActive === false) return false;
  if (banner.is_published === false || banner.isPublished === false) return false;
  if (banner.discount_enabled !== true && banner.discountEnabled !== true) return false;

  const pct = clampDiscountPercentage(banner.discount_percentage ?? banner.discountPercentage);
  if (pct <= 0) return false;

  const validFrom = parseValidityDate(banner.offer_valid_from ?? banner.offerValidFrom, false);
  const validUntil = parseValidityDate(banner.offer_valid_until ?? banner.offerValidUntil, true);

  if (validFrom && now.getTime() < validFrom.getTime()) return false;
  if (validUntil && now.getTime() > validUntil.getTime()) return false;

  return true;
}

/**
 * Calculates paise-exact discount breakdown for an INR amount.
 */
export function calculateDiscountedAmount(originalAmountInr, discountPercentage) {
  const originalPaise = Math.max(0, Math.round((Number(originalAmountInr) || 0) * 100));
  const pct = clampDiscountPercentage(discountPercentage);
  if (pct <= 0 || originalPaise <= 0) {
    return {
      originalAmount: originalPaise / 100,
      discountPercentage: 0,
      discountAmount: 0,
      finalAmount: originalPaise / 100,
      originalPaise,
      discountPaise: 0,
      finalPaise: originalPaise,
    };
  }

  const discountPaise = Math.round((originalPaise * pct) / 100);
  const finalPaise = Math.max(0, originalPaise - discountPaise);
  return {
    originalAmount: originalPaise / 100,
    discountPercentage: pct,
    discountAmount: discountPaise / 100,
    finalAmount: finalPaise / 100,
    originalPaise,
    discountPaise,
    finalPaise,
  };
}

/**
 * Resolves the single best non-stacking valid hotel room offer.
 * Priority: highest discount_percentage, tie-broken by lowest sort_order.
 */
export function resolveBestRoomOffer(banners = [], hotelId, roomId = null, now = new Date()) {
  if (!Array.isArray(banners) || !hotelId) return null;
  const targetHotelId = String(hotelId);
  const targetRoomId = roomId ? String(roomId) : null;

  const candidates = banners.filter((b) => {
    if (!b || String(b.hotel_id || '') !== targetHotelId) return false;
    if (b.banner_type && b.banner_type !== 'hotel') return false;
    if (!isOfferCurrentlyValid(b, now)) return false;

    const eligibleRooms = Array.isArray(b.eligible_room_ids) ? b.eligible_room_ids.filter(Boolean).map(String) : [];
    if (targetRoomId && eligibleRooms.length > 0 && !eligibleRooms.includes(targetRoomId)) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const pctDiff = clampDiscountPercentage(b.discount_percentage) - clampDiscountPercentage(a.discount_percentage);
    if (pctDiff !== 0) return pctDiff;
    return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
  });

  const best = candidates[0];
  return {
    offerId: best.id || String(best._id || ''),
    title: best.title || best.offer_badge_text || 'Hotel Offer',
    discountPercentage: clampDiscountPercentage(best.discount_percentage),
    badgeText: best.offer_badge_text || '',
    badgeColor: best.offer_badge_color || '#FF6A00',
    eligibleRoomIds: Array.isArray(best.eligible_room_ids) ? best.eligible_room_ids : [],
    validFrom: best.offer_valid_from || null,
    validUntil: best.offer_valid_until || null,
  };
}

/**
 * Resolves the single best non-stacking valid food offer for a specific food item.
 * Priority: valid hotel-specific food banner takes precedence over global food banner;
 * within the same scope, highest discount_percentage wins.
 */
export function resolveBestFoodOffer(foodBanners = [], hotelId, foodId = null, now = new Date()) {
  if (!Array.isArray(foodBanners) || foodBanners.length === 0) return null;
  const targetHotelId = hotelId ? String(hotelId) : '';
  const targetFoodId = foodId ? String(foodId) : null;

  const isEligible = (banner) => {
    if (!isOfferCurrentlyValid(banner, now)) return false;
    const eligibleFoods = Array.isArray(banner.eligible_food_ids ?? banner.eligibleFoodIds)
      ? (banner.eligible_food_ids ?? banner.eligibleFoodIds).filter(Boolean).map(String)
      : [];
    if (targetFoodId && eligibleFoods.length > 0 && !eligibleFoods.includes(targetFoodId)) {
      return false;
    }
    return true;
  };

  const hotelScoped = foodBanners.filter((b) => {
    const scope = String(b?.scope || '').toLowerCase();
    const bHotelId = String(b?.hotel_id || b?.hotelId || '');
    return scope !== 'global' && bHotelId && targetHotelId && bHotelId === targetHotelId && isEligible(b);
  });

  const globalScoped = foodBanners.filter((b) => {
    const scope = String(b?.scope || '').toLowerCase();
    const bHotelId = b?.hotel_id || b?.hotelId;
    return (scope === 'global' || (!scope && !bHotelId)) && isEligible(b);
  });

  const pool = hotelScoped.length > 0 ? hotelScoped : globalScoped;
  if (pool.length === 0) return null;

  pool.sort((a, b) => {
    const pctDiff = clampDiscountPercentage(b.discount_percentage ?? b.discountPercentage)
      - clampDiscountPercentage(a.discount_percentage ?? a.discountPercentage);
    if (pctDiff !== 0) return pctDiff;
    return (Number(a.sort_order ?? a.displayOrder) || 0) - (Number(b.sort_order ?? b.displayOrder) || 0);
  });

  const best = pool[0];
  return {
    offerId: best.id || String(best._id || ''),
    scope: String(best.scope || '').toLowerCase() === 'global' ? 'global' : 'hotel',
    title: best.title || best.offerText || best.offer_text || 'Food Offer',
    discountPercentage: clampDiscountPercentage(best.discount_percentage ?? best.discountPercentage),
    offerText: best.offerText || best.offer_text || '',
    validFrom: best.offer_valid_from || best.offerValidFrom || null,
    validUntil: best.offer_valid_until || best.offerValidUntil || null,
  };
}
