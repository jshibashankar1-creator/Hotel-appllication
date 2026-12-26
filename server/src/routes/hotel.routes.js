import { Router } from 'express';
import { notifyAdminNewHotel } from '../services/notification.service.js';
import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { Banner } from '../models/Banner.js';
import { persistModelUpsert, Hotel, Room } from '../db/mongoPersistence.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { resolveBestRoomOffer, calculateDiscountedAmount } from '../utils/discountEngine.js';

const router = Router();

async function getHotelBannersForPricing(hotelIds = []) {
  const idSet = new Set(hotelIds.map(id => String(id)));
  const allBanners = [];
  const seenIds = new Set();

  if (mongoose.connection.readyState === 1) {
    try {
      const mongoBanners = await Banner.find({
        hotel_id: { $in: Array.from(idSet) },
        $or: [{ banner_type: 'hotel' }, { banner_type: { $exists: false } }]
      }).lean();
      mongoBanners.forEach(mb => {
        const id = mb.id || String(mb._id);
        seenIds.add(id);
        allBanners.push({ ...mb, id });
      });
    } catch (err) {
      console.warn('[Hotels] MongoDB Banner pricing lookup fallback:', err.message);
    }
  }

  (db.getBanners ? db.getBanners() : (db.data.banners || [])).forEach(lb => {
    if (lb && idSet.has(String(lb.hotel_id)) && !seenIds.has(lb.id)) {
      allBanners.push(lb);
    }
  });

  return allBanners;
}

function attachRoomDiscounts(rooms = [], allBanners = [], hotelId) {
  return rooms.map(r => {
    const rawPrice = Number(r.price_per_night || r.price || 0);
    const offer = resolveBestRoomOffer(allBanners, hotelId, r.id);
    const calc = calculateDiscountedAmount(rawPrice, offer ? offer.discountPercentage : 0);
    return {
      ...r,
      original_price: calc.originalAmount,
      discount_percentage: calc.discountPercentage,
      discount_amount: calc.discountAmount,
      discounted_price: calc.finalAmount,
      applied_offer: offer || null,
    };
  });
}

async function resolvePrimaryBannerCoverMap(hotelIds = []) {
  const coverMap = new Map();
  if (!Array.isArray(hotelIds) || hotelIds.length === 0) return coverMap;

  const idSet = new Set(hotelIds.map(id => String(id)));
  const allBanners = [];
  const seenIds = new Set();

  if (mongoose.connection.readyState === 1) {
    try {
      const mongoBanners = await Banner.find({
        hotel_id: { $in: Array.from(idSet) },
        $or: [{ banner_type: 'hotel' }, { banner_type: { $exists: false } }]
      }).lean();
      mongoBanners.forEach(mb => {
        const id = mb.id || String(mb._id);
        seenIds.add(id);
        allBanners.push({ ...mb, id });
      });
    } catch (err) {
      console.warn('[Hotels] MongoDB Banner cover lookup fallback:', err.message);
    }
  }

  (db.getBanners ? db.getBanners() : (db.data.banners || [])).forEach(lb => {
    if (lb && idSet.has(String(lb.hotel_id)) && !seenIds.has(lb.id)) {
      allBanners.push(lb);
    }
  });

  const byHotel = new Map();
  allBanners
    .filter(b => b && b.is_active !== false && (b.image_url || b.cover_image))
    .forEach(b => {
      const hid = String(b.hotel_id);
      if (!byHotel.has(hid)) byHotel.set(hid, []);
      byHotel.get(hid).push(b);
    });

  byHotel.forEach((list, hid) => {
    list.sort((a, b) => {
      const orderDiff = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
      if (orderDiff !== 0) return orderDiff;
      return new Date(a.created_at || 0) - new Date(b.created_at || 0);
    });
    const img = list[0].image_url || list[0].cover_image;
    if (img) coverMap.set(hid, img);
  });

  return coverMap;
}

// GET /api/hotels (Public for Mobile App & Discovery)
router.get('/', async (req, res) => {
  const { city, minPrice, maxPrice, starCategory, search } = req.query;
  let hotels = db.getHotels().filter(h => h.status === 'active');

  if (city) {
    hotels = hotels.filter(h => h.city.toLowerCase() === city.toLowerCase());
  }

  if (starCategory) {
    hotels = hotels.filter(h => h.star_category === Number(starCategory));
  }

  if (search) {
    const q = search.toLowerCase();
    hotels = hotels.filter(h =>
      h.name.toLowerCase().includes(q) ||
      h.city.toLowerCase().includes(q) ||
      h.state.toLowerCase().includes(q) ||
      h.address.toLowerCase().includes(q)
    );
  }

  const hotelIds = hotels.map(h => h.id);
  const [coverMap, allPricingBanners] = await Promise.all([
    resolvePrimaryBannerCoverMap(hotelIds),
    getHotelBannersForPricing(hotelIds),
  ]);

  // Attach starting price and room inventory to each hotel
  const results = hotels.map(h => {
    const rawRooms = db.getRoomsByHotel(h.id);
    const roomsWithDiscounts = attachRoomDiscounts(rawRooms, allPricingBanners, h.id);
    const minOriginalPrice = roomsWithDiscounts.length > 0
      ? Math.min(...roomsWithDiscounts.map(r => r.original_price))
      : 5000;
    const minDiscountedPrice = roomsWithDiscounts.length > 0
      ? Math.min(...roomsWithDiscounts.map(r => r.discounted_price))
      : minOriginalPrice;
    const bestRoomWithOffer = roomsWithDiscounts.find(r => r.discount_percentage > 0) || null;
    const totalRooms = roomsWithDiscounts.reduce((acc, r) => acc + r.total_inventory, 0);
    const primaryCover = coverMap.get(String(h.id)) || h.cover_image;

    return {
      ...h,
      cover_image: primaryCover,
      coverImage: primaryCover,
      original_starting_price: minOriginalPrice,
      starting_price: minDiscountedPrice,
      discount_percentage: bestRoomWithOffer ? bestRoomWithOffer.discount_percentage : 0,
      discount_amount: bestRoomWithOffer ? bestRoomWithOffer.discount_amount : 0,
      active_offer: bestRoomWithOffer ? bestRoomWithOffer.applied_offer : null,
      rooms_count: totalRooms,
      available_rooms: totalRooms
    };
  });

  if (minPrice) {
    hotels = results.filter(h => h.starting_price >= Number(minPrice));
  }
  if (maxPrice) {
    hotels = results.filter(h => h.starting_price <= Number(maxPrice));
  }

  return res.json({ success: true, count: results.length, hotels: results });
});

// GET /api/hotels/admin & /api/hotels/admin/all (Admin Panel: All hotels with full administrative metadata)
const getAdminHotels = (req, res) => {
  const hotels = db.getHotels().map(h => {
    const rooms = db.getRoomsByHotel(h.id);
    const owner = db.getUserById(h.owner_id);
    const ownerKyc = db.getOwnerProfile(h.owner_id);

    return {
      ...h,
      rooms,
      owner_name: owner ? owner.name : h.owner_name,
      owner_email: owner ? owner.email : '',
      owner_phone: owner ? owner.phone : '',
      owner_kyc_status: ownerKyc ? ownerKyc.kyc_status : 'pending'
    };
  });

  return res.json({ success: true, count: hotels.length, hotels });
};

router.get('/admin', authenticate, requireRole('super_admin', 'admin'), getAdminHotels);
router.get('/admin/all', authenticate, requireRole('super_admin', 'admin'), getAdminHotels);

// GET /api/hotels/owner (Hotel Owner & Hotel Admin: Hotels belonging to authenticated user)
router.get('/owner', authenticate, requireRole('owner', 'super_admin', 'admin', 'hotel_admin'), async (req, res) => {
  const userHotels = db.getHotels().filter(h =>
    h.owner_id === req.user.id ||
    h.hotel_admin_id === req.user.id ||
    (req.user.hotel_id && h.id === req.user.hotel_id)
  );

  const coverMap = await resolvePrimaryBannerCoverMap(userHotels.map(h => h.id));
  const hotels = userHotels.map(h => {
    const rooms = db.getRoomsByHotel(h.id);
    const primaryCover = coverMap.get(String(h.id)) || h.cover_image;
    return { ...h, cover_image: primaryCover, coverImage: primaryCover, rooms };
  });

  return res.json({ success: true, count: hotels.length, hotels });
});

// GET /api/hotels/:id/summary (Lightweight hotel summary for fast card & header preview)
router.get('/:id/summary', (req, res) => {
  const hotel = db.getHotelById(req.params.id);
  if (!hotel) {
    return res.status(404).json({ success: false, message: 'Hotel not found.' });
  }

  const rooms = db.getRoomsByHotel(hotel.id);
  const minRoomPrice = rooms.length > 0
    ? Math.min(...rooms.map(r => r.price_per_night || r.price || 0))
    : (hotel.starting_price || 5000);
  const totalRooms = rooms.reduce((acc, r) => acc + (r.total_inventory || 1), 0);

  return res.json({
    success: true,
    summary: {
      id: hotel.id,
      name: hotel.name,
      hotel_type: hotel.hotel_type,
      city: hotel.city,
      state: hotel.state,
      address: hotel.address,
      rating: hotel.rating,
      reviews_count: hotel.reviews_count || (hotel.reviewsCount ? Number(hotel.reviewsCount) : 0),
      cover_image: hotel.cover_image,
      starting_price: minRoomPrice,
      rooms_count: totalRooms,
      status: hotel.status
    }
  });
});

// GET /api/hotels/:id (Single Hotel Details with Rooms, Reviews, Amenities)
router.get('/:id', async (req, res) => {
  const hotel = db.getHotelById(req.params.id);
  if (!hotel) {
    return res.status(404).json({ success: false, message: 'Hotel not found.' });
  }

  const [coverMap, allPricingBanners] = await Promise.all([
    resolvePrimaryBannerCoverMap([hotel.id]),
    getHotelBannersForPricing([hotel.id]),
  ]);
  const primaryCover = coverMap.get(String(hotel.id)) || hotel.cover_image;
  const rawRooms = db.getRoomsByHotel(hotel.id);
  const rooms = attachRoomDiscounts(rawRooms, allPricingBanners, hotel.id);
  const bestHotelOffer = resolveBestRoomOffer(allPricingBanners, hotel.id, null);
  const reviews = db.getReviews(hotel.id);
  const owner = db.getUserById(hotel.owner_id);

  return res.json({
    success: true,
    hotel: {
      ...hotel,
      cover_image: primaryCover,
      coverImage: primaryCover,
      active_offer: bestHotelOffer || null,
      rooms,
      reviews,
      owner_name: owner ? owner.name : hotel.owner_name
    }
  });
});

// POST /api/hotels/onboard (Owner & Hotel Admin Registration)
router.post('/onboard', authenticate, requireRole('owner', 'hotel_admin'), async (req, res) => {
  try {
    const {
      name,
      hotel_type,
      description,
      phone,
      email,
      address,
      city,
      state,
      country,
      postal_code,
      star_category,
      amenities,
      cover_image,
      gallery,
      rooms
    } = req.body;

    if (!name || !address || !city || !state) {
      return res.status(400).json({ success: false, message: 'Hotel name, address, city, and state are required.' });
    }

    const hotelId = `HTL-${Date.now().toString(36).toUpperCase()}`;

    const newHotel = db.transaction((data) => {
      const hotelObj = {
        id: hotelId,
        owner_id: req.user.id,
        owner_name: req.user.name,
        name,
        hotel_type: hotel_type || 'Luxury Hotel',
        description: description || '',
        address,
        city,
        state,
        country: country || 'India',
        postal_code: postal_code || '',
        rating: 5.0,
        reviews_count: 0,
        star_category: Number(star_category) || 4,
        status: 'under_review',
        cover_image: cover_image || 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&auto=format&fit=crop&q=80',
        gallery: gallery && gallery.length > 0 ? gallery : [
          'https://images.unsplash.com/photo-1582719508461-905c673771fd?w=1200&auto=format&fit=crop&q=80'
        ],
        amenities: amenities || ['Free High-Speed Wi-Fi', '24/7 Room Service', 'Swimming Pool'],
        created_at: new Date().toISOString()
      };
      data.hotels.push(hotelObj);

      // Create initial rooms if provided
      const createdRooms = [];
      if (rooms && Array.isArray(rooms)) {
        rooms.forEach((r, idx) => {
          const roomDoc = {
            id: `RM-${hotelId}-${idx + 1}`,
            hotel_id: hotelId,
            room_name: r.room_name || 'Deluxe Room',
            room_type: r.room_type || 'Deluxe',
            description: r.description || '',
            max_guests: Number(r.max_guests) || 2,
            total_inventory: Number(r.total_inventory) || 5,
            price_per_night: Number(r.price_per_night) || 5000,
            photos: r.photos || [hotelObj.cover_image],
            is_active: true
          };
          data.rooms.push(roomDoc);
          createdRooms.push(roomDoc);
        });
      }

      return { hotelObj, createdRooms };
    });

    await persistModelUpsert(Hotel, { id: newHotel.hotelObj.id }, newHotel.hotelObj);
    for (const r of newHotel.createdRooms) {
      await persistModelUpsert(Room, { id: r.id }, r);
    }

    notifyAdminNewHotel(newHotel.hotelObj);

    return res.status(201).json({
      success: true,
      message: 'Hotel property submitted successfully for administrative review.',
      hotel: newHotel.hotelObj
    });
  } catch (err) {
    console.error('Hotel onboarding error:', err);
    return res.status(500).json({ success: false, message: 'Failed to submit hotel onboarding.' });
  }
});

// PUT /api/hotels/:id (Owner or Admin updates hotel info)
router.put('/:id', authenticate, async (req, res) => {
  try {
    const hotel = db.getHotelById(req.params.id);
    if (!hotel) {
      return res.status(404).json({ success: false, message: 'Hotel not found.' });
    }

    const isPlatformAdmin = ['super_admin', 'admin'].includes(req.user.role);
    const isOwner = hotel.owner_id === req.user.id;
    const isAssignedHotelAdmin = hotel.hotel_admin_id === req.user.id || hotel.id === req.user.hotel_id;

    if (!isPlatformAdmin && !isOwner && !isAssignedHotelAdmin) {
      return res.status(403).json({ success: false, message: 'You are not authorized to update this hotel.' });
    }

    const updatedHotel = db.transaction((data) => {
      const idx = data.hotels.findIndex(h => h.id === req.params.id);
      if (idx !== -1) {
        data.hotels[idx] = {
          ...data.hotels[idx],
          ...req.body,
          id: hotel.id,
          owner_id: hotel.owner_id // preserve ownership
        };
        // Priority rule: active first banner is source of truth
        db.syncHotelCoverFromBanners(hotel.id, data);
        return data.hotels[idx];
      }
      return null;
    });

    if (updatedHotel) {
      await persistModelUpsert(Hotel, { id: updatedHotel.id }, updatedHotel);
    }

    return res.json({ success: true, message: 'Hotel updated successfully.', hotel: updatedHotel });
  } catch (err) {
    console.error('Hotel update persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist hotel update.' });
  }
});

// PUT /api/hotels/:id/status (Hotel / Super Admin verifies/rejects/suspends hotel)
router.put('/:id/status', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'under_review', 'suspended'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Must be active, under_review, or suspended.' });
    }

    const updatedHotel = db.transaction((data) => {
      const idx = data.hotels.findIndex(h => h.id === req.params.id);
      if (idx !== -1) {
        data.hotels[idx].status = status;
        return data.hotels[idx];
      }
      return null;
    });

    if (!updatedHotel) {
      return res.status(404).json({ success: false, message: 'Hotel not found.' });
    }

    await persistModelUpsert(Hotel, { id: updatedHotel.id }, updatedHotel);

    db.addAuditLog({
      admin_id: req.user.id,
      admin_name: req.user.name,
      admin_role: req.user.role,
      action: status === 'active' ? 'HOTEL_APPROVED' : 'HOTEL_SUSPENDED',
      resource: 'Hotel',
      resource_id: updatedHotel.id,
      details: `Hotel '${updatedHotel.name}' status set to '${status}'.`,
      ip_address: req.ip || '127.0.0.1'
    });

    return res.json({
      success: true,
      message: `Hotel status updated to ${status.toUpperCase()}.`,
      hotel: updatedHotel
    });
  } catch (err) {
    console.error('Hotel status persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist hotel status.' });
  }
});

export default router;
