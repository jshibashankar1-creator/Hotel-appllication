import { Router } from 'express';
import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { Banner } from '../models/Banner.js';
import { persistModelUpsert, persistModelDelete, Hotel, Room, Booking, RoomAvailability } from '../db/mongoPersistence.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { clampDiscountPercentage } from '../utils/discountEngine.js';

const router = Router();

// Only Hotel Admin and Owner roles can access this router
router.use(authenticate, requireRole('hotel_admin', 'owner'));

// Helper: Resolve the authenticated user's assigned hotel
function getAssignedHotel(req, res) {
  const user = db.getUserById(req.user.id);
  const hotelId = req.user.hotel_id || (user ? user.hotel_id : null);
  const hotel = db.getHotels().find(
    h => h.owner_id === req.user.id || h.hotel_admin_id === req.user.id || (hotelId && h.id === hotelId)
  );
  if (!hotel) {
    res.status(404).json({
      success: false,
      message: 'Your hotel account has not been assigned to a property yet. Please contact Admin.'
    });
    return null;
  }
  return hotel;
}

// 1. GET /api/hotel-admin/dashboard (and /kpis) — Hotel-specific metrics
const handleDashboard = (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  const rooms = db.getRoomsByHotelId(hotel.id);
  const bookings = db.getBookings().filter(b => b.hotel_id === hotel.id);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todaysArrivals = bookings.filter(b => b.check_in_date === todayStr && b.booking_status === 'confirmed');
  const todaysDepartures = bookings.filter(b => b.check_out_date === todayStr && b.booking_status === 'checked_in');

  const occupiedRooms = bookings.filter(b => b.booking_status === 'checked_in').length;
  const totalRoomsCount = rooms.reduce((sum, r) => sum + (r.total_inventory || 1), 0);
  const availableRoomsCount = Math.max(0, totalRoomsCount - occupiedRooms);

  const upcomingBookings = bookings.filter(b => b.check_in_date >= todayStr && b.booking_status === 'confirmed');
  const hotelRevenue = bookings.reduce((sum, b) => sum + (b.owner_payout || 0), 0);

  const pendingCheckins = bookings.filter(b => b.check_in_date <= todayStr && b.booking_status === 'confirmed');
  const pendingCheckouts = bookings.filter(b => b.check_out_date <= todayStr && b.booking_status === 'checked_in');

  const kpis = {
    total_rooms: totalRoomsCount,
    available_rooms: availableRoomsCount,
    occupied_rooms: occupiedRooms,
    todays_arrivals: todaysArrivals.length,
    todays_departures: todaysDepartures.length,
    upcoming_bookings: upcomingBookings.length,
    hotel_revenue: hotelRevenue,
    pending_checkins: pendingCheckins.length,
    pending_checkouts: pendingCheckouts.length,
    total_bookings: bookings.length
  };

  return res.json({
    success: true,
    hotel: {
      id: hotel.id,
      name: hotel.name,
      city: hotel.city,
      status: hotel.status
    },
    data: {
      totalRooms: totalRoomsCount,
      availableRooms: availableRoomsCount,
      occupiedRooms: occupiedRooms,
      todaysArrivals: todaysArrivals.length,
      todaysDepartures: todaysDepartures.length,
      upcomingBookings: upcomingBookings.length,
      hotelRevenue: hotelRevenue,
      pendingCheckins: pendingCheckins.length,
      pendingCheckouts: pendingCheckouts.length
    },
    kpis,
    recent_bookings: bookings.slice(0, 10)
  });
};

router.get('/dashboard', handleDashboard);
router.get('/kpis', handleDashboard);

// 2. GET /api/hotel-admin/property & /hotel — Get Assigned Hotel Details
const handleGetHotel = (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;
  db.syncHotelCoverFromBanners(hotel.id);
  const refreshed = db.getHotelById(hotel.id) || hotel;
  return res.json({ success: true, hotel: refreshed, property: refreshed });
};
router.get('/hotel', handleGetHotel);
router.get('/property', handleGetHotel);

// 3. PUT /api/hotel-admin/property & /hotel — Update Assigned Hotel Details
const handleUpdateHotel = async (req, res) => {
  try {
    const hotel = getAssignedHotel(req, res);
    if (!hotel) return;

    const { name, description, address, city, state, postal_code, pincode, amenities, cover_image, gallery } = req.body;

    const updatedHotel = db.transaction(data => {
      const target = data.hotels.find(h => h.id === hotel.id);
      if (!target) return null;

      if (name) target.name = name.trim();
      if (description !== undefined) target.description = description;
      if (address !== undefined) target.address = address;
      if (city !== undefined) target.city = city;
      if (state !== undefined) target.state = state;
      if (postal_code !== undefined) target.postal_code = postal_code;
      if (pincode !== undefined) target.pincode = pincode;
      if (amenities !== undefined) target.amenities = amenities;
      if (cover_image !== undefined) target.cover_image = cover_image;
      if (gallery !== undefined) target.gallery = gallery;

      // Defined priority rule: active first banner is source of truth
      db.syncHotelCoverFromBanners(hotel.id, data);

      return target;
    });

    if (updatedHotel) {
      await persistModelUpsert(Hotel, { id: updatedHotel.id }, updatedHotel);
    }

    return res.json({ success: true, message: 'Property details updated successfully.', hotel: updatedHotel, property: updatedHotel });
  } catch (err) {
    console.error('Hotel admin property update error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist property update.' });
  }
};
router.put('/hotel', handleUpdateHotel);
router.put('/property', handleUpdateHotel);

// 4. GET /api/hotel-admin/rooms — Rooms belonging exclusively to this hotel
router.get('/rooms', (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;
  const rooms = db.getRoomsByHotelId(hotel.id);
  return res.json({ success: true, count: rooms.length, rooms });
});

// 5. POST /api/hotel-admin/rooms — Create Room in this hotel
router.post('/rooms', requireRole('hotel_admin'), async (req, res) => {
  try {
    const hotel = getAssignedHotel(req, res);
    if (!hotel) return;

    const { name, room_name, type, room_type, base_price, price_per_night, total_inventory, max_occupancy, max_guests, bed_type, amenities, images, photos } = req.body;
    const finalName = (room_name || name || '').trim();
    const finalPrice = Number(price_per_night ?? base_price);
    if (!finalName || !finalPrice) {
      return res.status(400).json({ success: false, message: 'Room name and base price are required.' });
    }

    const newRoom = {
      id: `RM-${Date.now()}`,
      hotel_id: hotel.id,
      room_name: finalName,
      name: finalName,
      room_type: room_type || type || 'Deluxe Room',
      type: room_type || type || 'Deluxe Room',
      price_per_night: finalPrice,
      base_price: finalPrice,
      total_inventory: Number(total_inventory) || 1,
      max_guests: Number(max_guests ?? max_occupancy) || 2,
      max_occupancy: Number(max_guests ?? max_occupancy) || 2,
      bed_type: bed_type || 'King Bed',
      amenities: amenities || ['Wi-Fi', 'Air Conditioning', 'Ensuite Bathroom'],
      photos: photos || images || [],
      images: images || photos || [],
      is_active: true,
      created_at: new Date().toISOString()
    };

    await persistModelUpsert(Room, { id: newRoom.id }, newRoom);
    db.transaction(data => {
      data.rooms.push(newRoom);
    });

    return res.status(201).json({ success: true, message: 'Room category created.', room: newRoom });
  } catch (err) {
    console.error('Hotel admin room create error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist room.' });
  }
});

// 6. PUT /api/hotel-admin/rooms/:id — Update Room belonging to this hotel
router.put('/rooms/:id', requireRole('hotel_admin'), async (req, res) => {
  try {
    const hotel = getAssignedHotel(req, res);
    if (!hotel) return;

    const roomId = req.params.id;
    const updatedRoom = db.transaction(data => {
      const target = data.rooms.find(r => r.id === roomId && r.hotel_id === hotel.id);
      if (!target) return null;

      Object.assign(target, req.body, { id: target.id, hotel_id: hotel.id });
      if (req.body.name && !req.body.room_name) target.room_name = req.body.name;
      if (req.body.base_price !== undefined && req.body.price_per_night === undefined) target.price_per_night = Number(req.body.base_price);
      return target;
    });

    if (!updatedRoom) {
      return res.status(404).json({ success: false, message: 'Room not found or does not belong to your hotel.' });
    }

    await persistModelUpsert(Room, { id: updatedRoom.id }, updatedRoom);

    return res.json({ success: true, message: 'Room updated.', room: updatedRoom });
  } catch (err) {
    console.error('Hotel admin room update error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist room update.' });
  }
});

// 6b. DELETE /api/hotel-admin/rooms/:id — Delete Room strictly belonging to this hotel
router.delete('/rooms/:id', requireRole('hotel_admin'), async (req, res) => {
  try {
    const hotel = getAssignedHotel(req, res);
    if (!hotel) return;

    const roomId = req.params.id;
    let deleted = false;

    db.transaction(data => {
      const idx = data.rooms.findIndex(r => r.id === roomId && r.hotel_id === hotel.id);
      if (idx !== -1) {
        data.rooms.splice(idx, 1);
        deleted = true;
      }
    });

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Room not found or does not belong to your hotel.' });
    }

    await persistModelDelete(Room, { id: roomId, hotel_id: hotel.id });

    return res.json({ success: true, message: 'Room category deleted successfully.' });
  } catch (err) {
    console.error('Hotel admin room delete error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete room from database.' });
  }
});

// 7. GET /api/hotel-admin/availability — Availability matrix for hotel rooms
router.get('/availability', (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  const rooms = db.getRoomsByHotelId(hotel.id);
  const roomIds = new Set(rooms.map(r => r.id));

  const availability = db.getAvailability().filter(a => roomIds.has(a.room_id));
  return res.json({ success: true, count: availability.length, availability });
});

// 7b. PUT & POST /api/hotel-admin/availability — Block or update room availability
const handleUpdateAvailability = async (req, res) => {
  try {
    const hotel = getAssignedHotel(req, res);
    if (!hotel) return;

    const { roomId, room_id, date, dates, isBlocked, is_available, status, reason } = req.body;
    const targetRoomId = roomId || room_id;

    const rooms = db.getRoomsByHotelId(hotel.id);
    const belongs = rooms.some(r => r.id === targetRoomId);
    if (!belongs) {
      return res.status(403).json({ success: false, message: 'Room does not belong to your assigned hotel property.' });
    }

    const datesToUpdate = Array.isArray(dates) ? dates : (date ? [date] : []);
    if (datesToUpdate.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one date is required.' });
    }

    const touchedAvail = [];
    db.transaction(data => {
      if (!data.room_availability) data.room_availability = [];
      datesToUpdate.forEach(d => {
        let existing = data.room_availability.find(a => a.room_id === targetRoomId && a.date === d);
        if (existing) {
          existing.status = status || (isBlocked ? 'maintenance' : 'available');
          existing.is_available = is_available !== undefined ? is_available : !isBlocked;
          existing.reason = reason || existing.reason;
        } else {
          existing = {
            id: `AVL-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            hotel_id: hotel.id,
            room_id: targetRoomId,
            date: d,
            booked_count: 0,
            blocked_count: 0,
            status: status || (isBlocked ? 'maintenance' : 'available'),
            is_available: is_available !== undefined ? is_available : !isBlocked,
            reason: reason || 'Front desk management'
          };
          data.room_availability.push(existing);
        }
        touchedAvail.push(existing);
      });
    });

    for (const avail of touchedAvail) {
      await persistModelUpsert(RoomAvailability, { room_id: avail.room_id, date: avail.date }, avail);
    }

    return res.json({ success: true, message: 'Room availability updated.' });
  } catch (err) {
    console.error('Hotel admin availability persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist availability.' });
  }
};
router.put('/availability', handleUpdateAvailability);
router.post('/availability', handleUpdateAvailability);

// 8. GET /api/hotel-admin/bookings — Bookings belonging exclusively to this hotel
router.get('/bookings', (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  const bookings = db.getBookings().filter(b => b.hotel_id === hotel.id);
  return res.json({ success: true, count: bookings.length, bookings });
});

// 8b. GET /api/hotel-admin/check-ins — Today's and upcoming check-ins
router.get('/check-ins', (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  const todayStr = new Date().toISOString().slice(0, 10);
  const bookings = db.getBookings().filter(b => b.hotel_id === hotel.id);
  const arrivals = bookings.filter(b => b.check_in_date === todayStr && b.booking_status === 'confirmed');
  const checkedIn = bookings.filter(b => b.booking_status === 'checked_in');

  return res.json({
    success: true,
    todayArrivals: arrivals,
    activeStays: checkedIn,
    totalBookings: bookings.length
  });
});

// 9. POST & PUT /api/hotel-admin/check-in — Check in guest
const handleCheckIn = async (req, res) => {
  try {
    const hotel = getAssignedHotel(req, res);
    if (!hotel) return;

    const bookingId = req.body.bookingId || req.body.id || req.params.id;
    if (!bookingId) {
      return res.status(400).json({ success: false, message: 'Booking ID is required.' });
    }

    let updatedBooking = null;
    db.transaction(data => {
      const b = data.bookings.find(item => (item.id === bookingId || item.booking_code === bookingId) && item.hotel_id === hotel.id);
      if (b) {
        b.booking_status = 'checked_in';
        b.check_in_time = new Date().toISOString();
        updatedBooking = b;
      }
    });

    if (!updatedBooking) {
      return res.status(404).json({ success: false, message: 'Booking not found for your property.' });
    }

    await persistModelUpsert(Booking, { id: updatedBooking.id }, updatedBooking);

    return res.json({ success: true, message: 'Guest checked in successfully.', booking: updatedBooking });
  } catch (err) {
    console.error('Hotel admin check-in persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist check-in.' });
  }
};
router.post('/check-in', handleCheckIn);
router.put('/check-in', handleCheckIn);
router.post('/check-in/:id', handleCheckIn);

// 10. POST & PUT /api/hotel-admin/check-out — Check out guest
const handleCheckOut = async (req, res) => {
  try {
    const hotel = getAssignedHotel(req, res);
    if (!hotel) return;

    const bookingId = req.body.bookingId || req.body.id || req.params.id;
    if (!bookingId) {
      return res.status(400).json({ success: false, message: 'Booking ID is required.' });
    }

    let updatedBooking = null;
    db.transaction(data => {
      const b = data.bookings.find(item => (item.id === bookingId || item.booking_code === bookingId) && item.hotel_id === hotel.id);
      if (b) {
        b.booking_status = 'checked_out';
        b.check_out_time = new Date().toISOString();
        updatedBooking = b;
      }
    });

    if (!updatedBooking) {
      return res.status(404).json({ success: false, message: 'Booking not found for your property.' });
    }

    await persistModelUpsert(Booking, { id: updatedBooking.id }, updatedBooking);

    return res.json({ success: true, message: 'Guest checked out successfully.', booking: updatedBooking });
  } catch (err) {
    console.error('Hotel admin check-out persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist check-out.' });
  }
};
router.post('/check-out', handleCheckOut);
router.put('/check-out', handleCheckOut);
router.post('/check-out/:id', handleCheckOut);

// 11. GET /api/hotel-admin/earnings — Hotel net payouts (85%)
router.get('/earnings', (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  const bookings = db.getBookings().filter(b => b.hotel_id === hotel.id && b.payment_status === 'paid');
  const totalRevenue = bookings.reduce((sum, b) => sum + (b.total_amount || 0), 0);
  const platformCommission = bookings.reduce((sum, b) => sum + (b.commission_amount || 0), 0);
  const netEarnings = bookings.reduce((sum, b) => sum + (b.owner_payout || 0), 0);

  return res.json({
    success: true,
    hotel: { id: hotel.id, name: hotel.name },
    earnings: {
      gross_bookings_amount: totalRevenue,
      platform_commission_deducted: platformCommission,
      net_hotel_earnings: netEarnings,
      paid_bookings_count: bookings.length
    },
    transactions: bookings.map(b => ({
      booking_id: b.id,
      guest_name: b.guest_name,
      dates: `${b.check_in_date} to ${b.check_out_date}`,
      total_amount: b.total_amount,
      commission_amount: b.commission_amount,
      net_payout: b.owner_payout,
      date: b.created_at
    }))
  });
});

// 12. GET /api/hotel-admin/support — Helpdesk tickets for this hotel
router.get('/support', (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  const tickets = db.getSupportTickets().filter(t => t.hotel_id === hotel.id || t.user_id === req.user.id);
  return res.json({ success: true, count: tickets.length, tickets });
});

// 13. GET & PUT /api/hotel-admin/profile — Profile of the Hotel Admin
router.get('/profile', (req, res) => {
  const user = db.getUserById(req.user.id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User profile not found.' });
  }
  const hotel = db.getHotels().find(h => h.id === req.user.hotel_id || h.owner_id === user.id || h.hotel_admin_id === user.id);
  return res.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone || '',
      hotel_id: hotel ? hotel.id : user.hotel_id
    },
    hotel: hotel || null
  });
});

router.put('/profile', (req, res) => {
  const { name, phone } = req.body;
  const updatedUser = db.transaction(data => {
    const u = data.users.find(item => item.id === req.user.id);
    if (!u) return null;
    if (name) u.name = name.trim();
    if (phone !== undefined) u.phone = phone.trim();
    return u;
  });

  if (!updatedUser) {
    return res.status(404).json({ success: false, message: 'User profile not found.' });
  }

  return res.json({
    success: true,
    message: 'Profile updated successfully.',
    user: {
      id: updatedUser.id,
      name: updatedUser.name,
      email: updatedUser.email,
      role: updatedUser.role,
      phone: updatedUser.phone || ''
    }
  });
});

// --- 14. BANNER MANAGEMENT API ---

// GET /api/hotel-admin/banners
router.get('/banners', async (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  let banners = typeof db.getBannersByHotel === 'function'
    ? db.getBannersByHotel(hotel.id)
    : (db.data.banners || []).filter(b => b.hotel_id === hotel.id);

  if (mongoose.connection.readyState === 1) {
    try {
      const mongoBanners = await Banner.find({
        hotel_id: hotel.id,
        $or: [{ banner_type: 'hotel' }, { banner_type: { $exists: false } }]
      }).lean();
      if (mongoBanners.length > 0) {
        const mergedMap = new Map();
        banners.forEach(b => mergedMap.set(b.id, b));
        mongoBanners.forEach(mb => {
          const id = mb.id || String(mb._id);
          mergedMap.set(id, { ...mb, id });
        });
        banners = Array.from(mergedMap.values());
      }
    } catch (err) {
      console.warn('[HotelAdmin] MongoDB Banner read fallback:', err.message);
    }
  }

  // Sort by sort_order ASC, then created_at DESC
  banners.sort((a, b) => {
    if ((a.sort_order ?? 0) !== (b.sort_order ?? 0)) return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });

  return res.json({ success: true, count: banners.length, banners });
});

// POST /api/hotel-admin/banners
router.post('/banners', requireRole('hotel_admin', 'owner', 'super_admin', 'admin'), async (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  // Cross-hotel authorization check: Never trust arbitrary client-provided hotel_id
  const targetHotelId = req.body.hotel_id || req.body.property_id;
  if (targetHotelId && String(targetHotelId) !== String(hotel.id)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied: You are not authorized to create banners for another hotel property.'
    });
  }

  const {
    title,
    image_url,
    image_public_id,
    sort_order,
    is_active,
    offer_badge_enabled,
    offer_badge_text,
    offer_badge_color,
    discount_enabled,
    discount_percentage,
    eligible_room_ids,
    offer_valid_from,
    offer_valid_until
  } = req.body;
  if (!image_url) {
    return res.status(400).json({ success: false, message: 'Image URL is required.' });
  }

  const badgeEnabled = offer_badge_enabled === true || offer_badge_enabled === 'true';
  const badgeText = typeof offer_badge_text === 'string' ? offer_badge_text.trim() : '';
  const badgeColor = (typeof offer_badge_color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(offer_badge_color.trim()))
    ? offer_badge_color.trim()
    : '#FF6A00';
  const discEnabled = discount_enabled === true || discount_enabled === 'true';
  const discPct = clampDiscountPercentage(discount_percentage);
  const eligibleRooms = Array.isArray(eligible_room_ids) ? eligible_room_ids.filter(Boolean).map(String) : [];
  const validFrom = offer_valid_from ? String(offer_valid_from).trim() : null;
  const validUntil = offer_valid_until ? String(offer_valid_until).trim() : null;

  const newBanner = {
    id: `BNR-${Date.now()}`,
    hotel_id: hotel.id,
    title: title || '',
    image_url,
    image_public_id: image_public_id || null,
    sort_order: Number(sort_order) || 0,
    is_active: is_active !== undefined ? is_active : true,
    offer_badge_enabled: badgeEnabled,
    offer_badge_text: badgeText,
    offer_badge_color: badgeColor,
    discount_enabled: discEnabled,
    discount_percentage: discPct,
    eligible_room_ids: eligibleRooms,
    offer_valid_from: validFrom,
    offer_valid_until: validUntil,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  let createdBanner = newBanner;
  db.transaction(data => {
    if (!data.banners) data.banners = [];
    // Avoid duplicate banner insertion if retrying with the same image_url and hotel_id within a short window
    const existing = data.banners.find(b => b.hotel_id === hotel.id && b.image_url === image_url);
    if (existing) {
      if (title !== undefined) existing.title = title || '';
      if (sort_order !== undefined) existing.sort_order = Number(sort_order) || 0;
      if (is_active !== undefined) existing.is_active = is_active;
      if (image_public_id !== undefined) existing.image_public_id = image_public_id;
      if (offer_badge_enabled !== undefined) existing.offer_badge_enabled = badgeEnabled;
      if (offer_badge_text !== undefined) existing.offer_badge_text = badgeText;
      if (offer_badge_color !== undefined) existing.offer_badge_color = badgeColor;
      if (discount_enabled !== undefined) existing.discount_enabled = discEnabled;
      if (discount_percentage !== undefined) existing.discount_percentage = discPct;
      if (eligible_room_ids !== undefined) existing.eligible_room_ids = eligibleRooms;
      if (offer_valid_from !== undefined) existing.offer_valid_from = validFrom;
      if (offer_valid_until !== undefined) existing.offer_valid_until = validUntil;
      existing.updated_at = new Date().toISOString();
      createdBanner = existing;
    } else {
      data.banners.push(newBanner);
    }
    db.syncHotelCoverFromBanners(hotel.id, data);
  });

  if (mongoose.connection.readyState === 1) {
    try {
      await Banner.findOneAndUpdate(
        { id: createdBanner.id },
        {
          $set: {
            id: createdBanner.id,
            hotel_id: createdBanner.hotel_id,
            banner_type: 'hotel',
            scope: 'hotel',
            title: createdBanner.title,
            image_url: createdBanner.image_url,
            image_public_id: createdBanner.image_public_id,
            sort_order: createdBanner.sort_order,
            is_active: createdBanner.is_active,
            is_published: true,
            offer_badge_enabled: Boolean(createdBanner.offer_badge_enabled),
            offer_badge_text: createdBanner.offer_badge_text || '',
            offer_badge_color: createdBanner.offer_badge_color || '#FF6A00',
            discount_enabled: Boolean(createdBanner.discount_enabled),
            discount_percentage: clampDiscountPercentage(createdBanner.discount_percentage),
            eligible_room_ids: Array.isArray(createdBanner.eligible_room_ids) ? createdBanner.eligible_room_ids : [],
            offer_valid_from: createdBanner.offer_valid_from ? new Date(createdBanner.offer_valid_from) : null,
            offer_valid_until: createdBanner.offer_valid_until ? new Date(createdBanner.offer_valid_until) : null,
          }
        },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (err) {
      console.warn('[HotelAdmin] MongoDB Banner create sync error:', err.message);
    }
  }

  return res.status(201).json({ success: true, message: 'Banner saved successfully.', banner: createdBanner });
});

// PUT /api/hotel-admin/banners/:id
router.put('/banners/:id', requireRole('hotel_admin', 'owner', 'super_admin', 'admin'), async (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  // Cross-hotel authorization check: Never allow updating banner to another hotel
  const targetHotelId = req.body.hotel_id || req.body.property_id;
  if (targetHotelId && String(targetHotelId) !== String(hotel.id)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied: You are not authorized to modify banners for another hotel property.'
    });
  }

  const {
    title,
    image_url,
    image_public_id,
    sort_order,
    is_active,
    offer_badge_enabled,
    offer_badge_text,
    offer_badge_color,
    discount_enabled,
    discount_percentage,
    eligible_room_ids,
    offer_valid_from,
    offer_valid_until
  } = req.body;
  const bannerId = req.params.id;

  let updatedBanner = db.transaction(data => {
    if (!data.banners) data.banners = [];
    const target = data.banners.find(b => b.id === bannerId && b.hotel_id === hotel.id);
    if (!target) return null;

    if (title !== undefined) target.title = title;
    if (image_url !== undefined) target.image_url = image_url;
    if (image_public_id !== undefined) target.image_public_id = image_public_id;
    if (sort_order !== undefined) target.sort_order = Number(sort_order);
    if (is_active !== undefined) target.is_active = is_active;
    if (offer_badge_enabled !== undefined) {
      target.offer_badge_enabled = offer_badge_enabled === true || offer_badge_enabled === 'true';
    }
    if (offer_badge_text !== undefined) {
      target.offer_badge_text = typeof offer_badge_text === 'string' ? offer_badge_text.trim() : '';
    }
    if (offer_badge_color !== undefined) {
      target.offer_badge_color = (typeof offer_badge_color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(offer_badge_color.trim()))
        ? offer_badge_color.trim()
        : '#FF6A00';
    }
    if (discount_enabled !== undefined) {
      target.discount_enabled = discount_enabled === true || discount_enabled === 'true';
    }
    if (discount_percentage !== undefined) {
      target.discount_percentage = clampDiscountPercentage(discount_percentage);
    }
    if (eligible_room_ids !== undefined) {
      target.eligible_room_ids = Array.isArray(eligible_room_ids) ? eligible_room_ids.filter(Boolean).map(String) : [];
    }
    if (offer_valid_from !== undefined) {
      target.offer_valid_from = offer_valid_from ? String(offer_valid_from).trim() : null;
    }
    if (offer_valid_until !== undefined) {
      target.offer_valid_until = offer_valid_until ? String(offer_valid_until).trim() : null;
    }
    target.updated_at = new Date().toISOString();

    db.syncHotelCoverFromBanners(hotel.id, data);
    return target;
  });

  if (!updatedBanner && mongoose.connection.readyState === 1) {
    try {
      const lookupFilter = mongoose.Types.ObjectId.isValid(bannerId)
        ? { $or: [{ id: bannerId }, { _id: bannerId }] }
        : { id: bannerId };
      const existingMongo = await Banner.findOne(lookupFilter).lean();
      if (existingMongo) {
        if (String(existingMongo.hotel_id || '') !== String(hotel.id)) {
          return res.status(403).json({
            success: false,
            message: 'Access denied: You are not authorized to modify banners for another hotel property.'
          });
        }

        const merged = {
          ...existingMongo,
          id: existingMongo.id || String(existingMongo._id),
          hotel_id: hotel.id,
          title: title !== undefined ? title : (existingMongo.title || ''),
          image_url: image_url !== undefined ? image_url : (existingMongo.image_url || existingMongo.cover_image || ''),
          image_public_id: image_public_id !== undefined ? image_public_id : existingMongo.image_public_id,
          sort_order: sort_order !== undefined ? Number(sort_order) : (existingMongo.sort_order ?? 0),
          is_active: is_active !== undefined ? is_active : (existingMongo.is_active !== false),
          offer_badge_enabled: offer_badge_enabled !== undefined
            ? (offer_badge_enabled === true || offer_badge_enabled === 'true')
            : Boolean(existingMongo.offer_badge_enabled),
          offer_badge_text: offer_badge_text !== undefined
            ? (typeof offer_badge_text === 'string' ? offer_badge_text.trim() : '')
            : (existingMongo.offer_badge_text || ''),
          offer_badge_color: offer_badge_color !== undefined
            ? ((typeof offer_badge_color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(offer_badge_color.trim()))
              ? offer_badge_color.trim()
              : '#FF6A00')
            : (existingMongo.offer_badge_color || '#FF6A00'),
          discount_enabled: discount_enabled !== undefined
            ? (discount_enabled === true || discount_enabled === 'true')
            : Boolean(existingMongo.discount_enabled),
          discount_percentage: discount_percentage !== undefined
            ? clampDiscountPercentage(discount_percentage)
            : clampDiscountPercentage(existingMongo.discount_percentage),
          eligible_room_ids: eligible_room_ids !== undefined
            ? (Array.isArray(eligible_room_ids) ? eligible_room_ids.filter(Boolean).map(String) : [])
            : (Array.isArray(existingMongo.eligible_room_ids) ? existingMongo.eligible_room_ids : []),
          offer_valid_from: offer_valid_from !== undefined
            ? (offer_valid_from ? String(offer_valid_from).trim() : null)
            : existingMongo.offer_valid_from,
          offer_valid_until: offer_valid_until !== undefined
            ? (offer_valid_until ? String(offer_valid_until).trim() : null)
            : existingMongo.offer_valid_until,
          updated_at: new Date().toISOString(),
        };

        db.transaction(data => {
          if (!data.banners) data.banners = [];
          const idx = data.banners.findIndex(b => b.id === merged.id);
          if (idx >= 0) data.banners[idx] = merged;
          else data.banners.push(merged);
          db.syncHotelCoverFromBanners(hotel.id, data);
        });
        updatedBanner = merged;
      }
    } catch (err) {
      console.warn('[HotelAdmin] MongoDB Banner lookup during update failed:', err.message);
    }
  }

  if (!updatedBanner) {
    return res.status(404).json({ success: false, message: 'Banner not found or unauthorized.' });
  }

  if (mongoose.connection.readyState === 1) {
    try {
      await Banner.findOneAndUpdate(
        { id: updatedBanner.id, hotel_id: hotel.id },
        {
          $set: {
            title: updatedBanner.title,
            image_url: updatedBanner.image_url,
            image_public_id: updatedBanner.image_public_id,
            sort_order: updatedBanner.sort_order,
            is_active: updatedBanner.is_active,
            offer_badge_enabled: Boolean(updatedBanner.offer_badge_enabled),
            offer_badge_text: updatedBanner.offer_badge_text || '',
            offer_badge_color: updatedBanner.offer_badge_color || '#FF6A00',
            discount_enabled: Boolean(updatedBanner.discount_enabled),
            discount_percentage: clampDiscountPercentage(updatedBanner.discount_percentage),
            eligible_room_ids: Array.isArray(updatedBanner.eligible_room_ids) ? updatedBanner.eligible_room_ids : [],
            offer_valid_from: updatedBanner.offer_valid_from ? new Date(updatedBanner.offer_valid_from) : null,
            offer_valid_until: updatedBanner.offer_valid_until ? new Date(updatedBanner.offer_valid_until) : null,
          }
        },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (err) {
      console.warn('[HotelAdmin] MongoDB Banner update sync error:', err.message);
    }
  }

  return res.json({ success: true, message: 'Banner updated.', banner: updatedBanner });
});

// PATCH /api/hotel-admin/banners/:id/status
router.patch('/banners/:id/status', requireRole('hotel_admin', 'owner', 'super_admin', 'admin'), async (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  const { is_active } = req.body;
  if (is_active === undefined) {
    return res.status(400).json({ success: false, message: 'is_active status is required.' });
  }
  const bannerId = req.params.id;

  let updatedBanner = db.transaction(data => {
    if (!data.banners) data.banners = [];
    const target = data.banners.find(b => b.id === bannerId && b.hotel_id === hotel.id);
    if (!target) return null;

    target.is_active = is_active;
    target.updated_at = new Date().toISOString();

    db.syncHotelCoverFromBanners(hotel.id, data);
    return target;
  });

  if (!updatedBanner && mongoose.connection.readyState === 1) {
    try {
      const existingMongo = await Banner.findOne({ id: bannerId }).lean();
      if (existingMongo) {
        if (String(existingMongo.hotel_id || '') !== String(hotel.id)) {
          return res.status(403).json({ success: false, message: 'Access denied: You are not authorized to modify banners for another hotel property.' });
        }
        updatedBanner = { ...existingMongo, id: existingMongo.id || String(existingMongo._id), is_active, updated_at: new Date().toISOString() };
        db.transaction(data => {
          if (!data.banners) data.banners = [];
          data.banners.push(updatedBanner);
          db.syncHotelCoverFromBanners(hotel.id, data);
        });
      }
    } catch (err) {
      console.warn('[HotelAdmin] MongoDB Banner status lookup failed:', err.message);
    }
  }

  if (!updatedBanner) {
    return res.status(404).json({ success: false, message: 'Banner not found or unauthorized.' });
  }

  if (mongoose.connection.readyState === 1) {
    try {
      await Banner.findOneAndUpdate(
        { id: updatedBanner.id, hotel_id: hotel.id },
        { $set: { is_active: updatedBanner.is_active } }
      );
    } catch (err) {
      console.warn('[HotelAdmin] MongoDB Banner status sync error:', err.message);
    }
  }

  return res.json({ success: true, message: 'Banner status updated.', banner: updatedBanner });
});

// DELETE /api/hotel-admin/banners/:id
router.delete('/banners/:id', requireRole('hotel_admin', 'owner', 'super_admin', 'admin'), async (req, res) => {
  const hotel = getAssignedHotel(req, res);
  if (!hotel) return;

  const bannerId = req.params.id;
  let deleted = false;

  db.transaction(data => {
    if (!data.banners) data.banners = [];
    const idx = data.banners.findIndex(b => b.id === bannerId && b.hotel_id === hotel.id);
    if (idx !== -1) {
      data.banners.splice(idx, 1);
      deleted = true;
      db.syncHotelCoverFromBanners(hotel.id, data);
    }
  });

  if (!deleted && mongoose.connection.readyState === 1) {
    try {
      const existingMongo = await Banner.findOne({ id: bannerId }).lean();
      if (existingMongo) {
        if (String(existingMongo.hotel_id || '') !== String(hotel.id)) {
          return res.status(403).json({ success: false, message: 'Access denied: You are not authorized to delete banners for another hotel property.' });
        }
        deleted = true;
      }
    } catch (err) {
      console.warn('[HotelAdmin] MongoDB Banner delete lookup failed:', err.message);
    }
  }

  if (!deleted) {
    return res.status(404).json({ success: false, message: 'Banner not found or unauthorized.' });
  }

  if (mongoose.connection.readyState === 1) {
    try {
      await Banner.deleteOne({ id: bannerId, hotel_id: hotel.id });
    } catch (err) {
      console.warn('[HotelAdmin] MongoDB Banner delete sync error:', err.message);
    }
  }

  return res.json({ success: true, message: 'Banner deleted successfully.' });
});

export default router;
