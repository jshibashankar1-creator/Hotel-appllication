import { Router } from 'express';
import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { User } from '../models/User.js';
import { Hotel } from '../models/Hotel.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

async function resolveHotelById(hotelId) {
  if (!hotelId) return null;
  if (mongoose.connection.readyState === 1) {
    const mongoHotel = await Hotel.findOne({ id: hotelId }).lean();
    if (mongoHotel) return mongoHotel;
  }
  return db.getHotelById(hotelId) || null;
}

async function resolveActiveHotelsByIds(hotelIds) {
  if (!Array.isArray(hotelIds) || hotelIds.length === 0) return [];
  const byId = new Map();

  if (mongoose.connection.readyState === 1) {
    const mongoHotels = await Hotel.find({ id: { $in: hotelIds }, status: 'active' }).lean();
    for (const h of mongoHotels) {
      byId.set(h.id, h);
    }
  }

  for (const id of hotelIds) {
    if (!byId.has(id)) {
      const localHotel = db.getHotelById(id);
      if (localHotel && localHotel.status === 'active') {
        byId.set(id, localHotel);
      }
    }
  }

  return hotelIds.map((id) => byId.get(id)).filter(Boolean);
}

// ============================================================================
// WISHLIST (MongoDB User.wishlist source of truth with local fallback)
// ============================================================================
router.get('/wishlist', authenticate, async (req, res) => {
  try {
    let userWishlist = [];

    if (mongoose.connection.readyState === 1) {
      const userDoc = await User.findOne({ id: req.user.id }).select('wishlist').lean();
      if (userDoc && Array.isArray(userDoc.wishlist)) {
        userWishlist = userDoc.wishlist;
      } else {
        db.load();
        userWishlist = db.data.wishlists?.[req.user.id] || [];
      }
    } else {
      db.load();
      userWishlist = db.data.wishlists?.[req.user.id] || [];
    }

    const uniqueIds = [...new Set(userWishlist.filter(Boolean).map(String))];
    const hotels = await resolveActiveHotelsByIds(uniqueIds);

    return res.json({
      success: true,
      count: hotels.length,
      wishlistIds: hotels.map((h) => h.id),
      hotels
    });
  } catch (err) {
    console.error('[Wishlist] GET error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load wishlist.' });
  }
});

router.post('/wishlist/:hotelId', authenticate, async (req, res) => {
  try {
    const hotelId = String(req.params.hotelId || '').trim();
    const hotel = await resolveHotelById(hotelId);

    if (!hotel) {
      return res.status(404).json({ success: false, message: 'Hotel not found.' });
    }

    let wishlistIds = [];
    if (mongoose.connection.readyState === 1) {
      const updatedUser = await User.findOneAndUpdate(
        { id: req.user.id },
        { $addToSet: { wishlist: hotelId } },
        { new: true, select: 'wishlist' }
      ).lean();
      if (updatedUser && Array.isArray(updatedUser.wishlist)) {
        wishlistIds = updatedUser.wishlist;
      }
    }

    db.transaction((data) => {
      if (!data.wishlists) data.wishlists = {};
      if (!data.wishlists[req.user.id]) data.wishlists[req.user.id] = [];

      if (!data.wishlists[req.user.id].includes(hotelId)) {
        data.wishlists[req.user.id].push(hotelId);
      }
      if (wishlistIds.length === 0) {
        wishlistIds = [...data.wishlists[req.user.id]];
      }
      return true;
    });

    return res.json({
      success: true,
      message: 'Added to wishlist.',
      hotelId,
      wishlistIds
    });
  } catch (err) {
    console.error('[Wishlist] POST error:', err);
    return res.status(500).json({ success: false, message: 'Failed to add hotel to wishlist.' });
  }
});

router.delete('/wishlist/:hotelId', authenticate, async (req, res) => {
  try {
    const hotelId = String(req.params.hotelId || '').trim();

    let wishlistIds = null;
    if (mongoose.connection.readyState === 1) {
      const updatedUser = await User.findOneAndUpdate(
        { id: req.user.id },
        { $pull: { wishlist: hotelId } },
        { new: true, select: 'wishlist' }
      ).lean();
      if (updatedUser && Array.isArray(updatedUser.wishlist)) {
        wishlistIds = updatedUser.wishlist;
      }
    }

    db.transaction((data) => {
      if (!data.wishlists) data.wishlists = {};
      if (data.wishlists[req.user.id]) {
        data.wishlists[req.user.id] = data.wishlists[req.user.id].filter(id => id !== hotelId);
      }
      if (wishlistIds === null) {
        wishlistIds = [...(data.wishlists[req.user.id] || [])];
      }
      return true;
    });

    return res.json({
      success: true,
      message: 'Removed from wishlist.',
      hotelId,
      wishlistIds
    });
  } catch (err) {
    console.error('[Wishlist] DELETE error:', err);
    return res.status(500).json({ success: false, message: 'Failed to remove hotel from wishlist.' });
  }
});

// ============================================================================
// PAYMENT METHODS
// ============================================================================
router.get('/payment-methods', authenticate, (req, res) => {
  // We do NOT store raw card numbers. We return safe metadata.
  // Assuming no persistent saved cards in Razorpay TEST mode are supported by architecture.
  return res.json({ 
    success: true, 
    methods: [], 
    message: 'Payment methods are securely managed during checkout via Razorpay.' 
  });
});

// ============================================================================
// OFFERS
// ============================================================================
router.get('/offers', authenticate, (req, res) => {
  if (!db.data.offers) {
    // Generate some default active offers if array doesn't exist
    db.data.offers = [
      {
        id: 'OFFER-1',
        title: 'VIP Weekend Getaway',
        description: 'Get 15% off on luxury suites this weekend.',
        discount_pct: 15,
        status: 'active',
        valid_until: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      },
      {
        id: 'OFFER-2',
        title: 'Free Airport Transfer',
        description: 'Complimentary premium pickup for stays over 3 nights.',
        discount_pct: 0,
        status: 'active',
        valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      }
    ];
  }
  
  const activeOffers = db.data.offers.filter(o => o.status === 'active' && new Date(o.valid_until) > new Date());
  return res.json({ success: true, count: activeOffers.length, offers: activeOffers });
});

// ============================================================================
// REWARDS
// ============================================================================
router.get('/rewards', authenticate, (req, res) => {
  if (!db.data.rewards) db.data.rewards = {};
  
  if (!db.data.rewards[req.user.id]) {
    // Calculate initial rewards based on completed bookings
    const completedBookings = db.getBookings().filter(b => b.customer_id === req.user.id && b.booking_status === 'confirmed');
    const points = completedBookings.length * 500; // 500 points per booking
    db.transaction((data) => {
      if (!data.rewards) data.rewards = {};
      data.rewards[req.user.id] = {
        points_balance: points,
        lifetime_points: points,
        redeemed_points: 0,
        updated_at: new Date().toISOString()
      };
      return true;
    });
  }

  return res.json({ success: true, rewards: db.data.rewards[req.user.id] });
});

// ============================================================================
// MEMBERSHIP
// ============================================================================
router.get('/membership', authenticate, (req, res) => {
  if (!db.data.memberships) db.data.memberships = {};
  
  if (!db.data.memberships[req.user.id]) {
    // Calculate initial membership tier
    const completedBookings = db.getBookings().filter(b => b.customer_id === req.user.id && b.booking_status === 'confirmed');
    let tier = 'Member';
    if (completedBookings.length > 5) tier = 'Gold';
    if (completedBookings.length > 10) tier = 'Platinum';
    if (completedBookings.length > 20) tier = 'VIP';

    db.transaction((data) => {
      if (!data.memberships) data.memberships = {};
      data.memberships[req.user.id] = {
        membership_tier: tier,
        status: 'active',
        start_date: new Date().toISOString(),
        expiry_date: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        benefits: tier === 'VIP' ? ['Free Upgrades', 'Late Checkout'] : []
      };
      return true;
    });
  }

  return res.json({ success: true, membership: db.data.memberships[req.user.id] });
});

export default router;
