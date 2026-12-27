import express from 'express';
import crypto from 'crypto';
import {
  getRazorpayCredentials,
  getRazorpayInstance,
  formatRazorpayError,
} from '../utils/razorpay.js';
import {
  notifyFoodOrderStatus,
  notifyPaymentStatus,
  notifyOwnerNewFoodOrder,
  notifyOwnerPaymentUpdate,
} from '../services/notification.service.js';
import FoodItem from '../models/FoodItem.js';
import FoodOrder from '../models/FoodOrder.js';
import { Banner } from '../models/Banner.js';
import { persistModelUpsert, persistModelDelete } from '../db/mongoPersistence.js';
import { Hotel } from '../models/Hotel.js';
import { db } from '../db/database.js';
import { isMongoConnected } from '../db/mongo.js';
import { protect, restrictTo } from '../middleware/auth.js';
import {
  resolveBestFoodOffer,
  calculateDiscountedAmount,
  clampDiscountPercentage,
} from '../utils/discountEngine.js';

const router = express.Router();
const globalFoodBannerRouter = express.Router();
globalFoodBannerRouter.use(protect, restrictTo('super_admin', 'admin'));

function enrichRelationalFoodItem(item) {
  const hotelId = item.hotel_id || (typeof item.hotel === 'string' ? item.hotel : item.hotel?.id);
  const hotel = hotelId ? db.getHotelById(hotelId) : null;
  return {
    ...item,
    _id: item._id || item.id,
    id: item.id || item._id,
    hotel_id: hotelId || null,
    hotelName: hotel ? hotel.name : (item.hotelName || 'Partner Hotel'),
    hotel: hotel
      ? {
          id: hotel.id,
          _id: hotel._id || hotel.id,
          name: hotel.name,
          city: hotel.city,
          address: hotel.address,
          rating: hotel.rating,
          reviews_count: hotel.reviews_count,
          cover_image: hotel.cover_image,
        }
      : item.hotel || null,
  };
}

function enrichMongoFoodItem(doc) {
  const item = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const hotelObj = item.hotel && typeof item.hotel === 'object' ? item.hotel : null;
  const fallbackHotel = !hotelObj && item.hotel_id ? db.getHotelById(item.hotel_id) : null;
  const resolvedHotel = hotelObj || fallbackHotel;
  return {
    ...item,
    id: item.id || String(item._id),
    hotel_id: item.hotel_id || resolvedHotel?.id || (resolvedHotel?._id ? String(resolvedHotel._id) : null),
    hotelName: resolvedHotel?.name || item.hotelName || 'Partner Hotel',
    hotel: resolvedHotel || item.hotel || null,
  };
}

function filterFoodItems(items, { search, category, hotelId }) {
  let result = items;

  if (hotelId) {
    const targetId = String(hotelId).toLowerCase();
    result = result.filter((item) => {
      const hId = item.hotel_id || item.hotel?.id || item.hotel?._id || item.hotel;
      return hId && String(hId).toLowerCase() === targetId;
    });
  }

  if (category && String(category).toLowerCase() !== 'all') {
    const cat = String(category).trim().toLowerCase();
    result = result.filter((item) => {
      const itemCat = (item.category || '').toLowerCase();
      const itemCuisine = (item.cuisine || '').toLowerCase();
      return itemCat === cat || itemCuisine === cat || itemCat.includes(cat) || itemCuisine.includes(cat);
    });
  }

  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    result = result.filter((item) => {
      const name = (item.name || '').toLowerCase();
      const hotelName = (item.hotelName || item.hotel?.name || '').toLowerCase();
      const cuisine = (item.cuisine || '').toLowerCase();
      const itemCategory = (item.category || '').toLowerCase();
      const description = (item.description || '').toLowerCase();
      return (
        name.includes(q) ||
        hotelName.includes(q) ||
        cuisine.includes(q) ||
        itemCategory.includes(q) ||
        description.includes(q)
      );
    });
  }

  return result;
}

async function loadAllAvailableFoodItems(includeUnavailable = false) {
  if (isMongoConnected()) {
    try {
      const query = includeUnavailable ? {} : { isAvailable: true };
      const mongoItems = await FoodItem.find(query)
        .populate('hotel', 'id name city address rating reviews_count cover_image')
        .sort('displayOrder');
      if (mongoItems.length > 0) {
        return mongoItems.map(enrichMongoFoodItem);
      }
    } catch (err) {
      console.warn('[Food Routes] MongoDB query fallback to relational DB:', err.message);
    }
  }

  const relationalItems = db
    .getFoodItems()
    .filter((item) => includeUnavailable || item.isAvailable !== false)
    .sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0));

  return relationalItems.map(enrichRelationalFoodItem);
}

async function loadAllFoodBannersForDiscounts() {
  const localBanners = db.getFoodBanners ? db.getFoodBanners(null, null) : [];
  if (!isMongoConnected()) return localBanners;
  try {
    const mongoDocs = await Banner.find({ banner_type: 'food' }).lean();
    if (mongoDocs.length === 0) return localBanners;
    const map = new Map();
    localBanners.forEach(b => map.set(b.id, b));
    mongoDocs.forEach(doc => {
      const id = doc.id || String(doc._id);
      map.set(id, {
        ...doc,
        id,
        hotelId: doc.hotel_id || null,
        offerText: doc.offer_text || doc.offerText || '',
        isActive: doc.is_active !== false,
        isPublished: doc.is_published !== false,
        discountEnabled: Boolean(doc.discount_enabled),
        discountPercentage: Number(doc.discount_percentage) || 0,
        eligibleFoodIds: Array.isArray(doc.eligible_food_ids) ? doc.eligible_food_ids : [],
        offerValidFrom: doc.offer_valid_from || null,
        offerValidUntil: doc.offer_valid_until || null,
      });
    });
    return Array.from(map.values());
  } catch (err) {
    console.warn('[Food Routes] Banner discount load fallback:', err.message);
    return localBanners;
  }
}

function attachFoodItemDiscounts(items = [], allFoodBanners = []) {
  return items.map((item) => {
    const itemId = String(item.id || item._id || '');
    const hotelId = String(item.hotel_id || item.hotel?.id || item.hotel?._id || '');
    const offer = resolveBestFoodOffer(allFoodBanners, hotelId, itemId);
    const calc = calculateDiscountedAmount(item.price, offer ? offer.discountPercentage : 0);
    return {
      ...item,
      originalPrice: calc.originalAmount,
      discountPercentage: calc.discountPercentage,
      discountAmount: calc.discountAmount,
      discountedPrice: calc.finalAmount,
      appliedOffer: offer || null,
    };
  });
}

// Get all food items across all hotels (Public)
router.get('/', async (req, res) => {
  try {
    const { search, category, hotelId, includeUnavailable } = req.query;
    const [allItems, allFoodBanners] = await Promise.all([
      loadAllAvailableFoodItems(includeUnavailable === 'true'),
      loadAllFoodBannersForDiscounts(),
    ]);
    const withDiscounts = attachFoodItemDiscounts(allItems, allFoodBanners);
    const filtered = filterFoodItems(withDiscounts, { search, category, hotelId });
    res.status(200).json({ success: true, count: filtered.length, data: filtered });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Keep this public customer endpoint above the admin-only middleware below.
// GET /api/food/banners?hotelId=... or ?scope=global (Public: active food banners)
router.get('/banners', async (req, res) => {
  try {
    const scopeParam = req.query.scope ? String(req.query.scope).toLowerCase() : null;
    const hotelId = req.query.hotelId ? String(req.query.hotelId) : null;
    const isGlobal = scopeParam === 'global' || !hotelId;

    let banners = db
      .getFoodBanners(isGlobal ? null : hotelId, isGlobal ? 'global' : 'hotel')
      .filter((b) => b.isActive !== false && b.isPublished !== false && Boolean(b.image));

    if (banners.length === 0 && isMongoConnected()) {
      try {
        const query = isGlobal
          ? { banner_type: 'food', scope: 'global', is_active: true, is_published: { $ne: false } }
          : { hotel_id: hotelId, banner_type: 'food', scope: { $ne: 'global' }, is_active: true, is_published: { $ne: false } };
        const docs = await Banner.find(query)
          .sort({ sort_order: 1, created_at: 1 })
          .lean();
        banners = docs.map((d) => ({
          id: d.id || String(d._id),
          scope: d.scope || (d.hotel_id ? 'hotel' : 'global'),
          hotelId: d.hotel_id || null,
          title: d.title || '',
          subtitle: d.subtitle || '',
          image: d.image_url,
          offerText: d.offer_text || '',
          ctaLabel: d.cta_label || '',
          displayOrder: d.sort_order || 0,
          isActive: d.is_active !== false,
          isPublished: d.is_published !== false,
          createdAt: d.created_at,
          updatedAt: d.updated_at,
        }));
      } catch (mongoErr) {
        console.warn('[Food Banners] MongoDB read warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, count: banners.length, banners });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get food items for a specific hotel (Public)
router.get('/hotel/:hotelId', async (req, res) => {
  try {
    const { search, category, includeUnavailable } = req.query;
    const [allItems, allFoodBanners] = await Promise.all([
      loadAllAvailableFoodItems(includeUnavailable === 'true'),
      loadAllFoodBannersForDiscounts(),
    ]);
    const withDiscounts = attachFoodItemDiscounts(allItems, allFoodBanners);
    const filtered = filterFoodItems(withDiscounts, {
      search,
      category,
      hotelId: req.params.hotelId,
    });
    res.status(200).json({ success: true, count: filtered.length, data: filtered });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Helper: resolve hotels owned/managed by authenticated hotel_admin or owner
function getAuthorizedHotelsForUser(user) {
  const allHotels = db.getHotels();
  return allHotels.filter(
    (h) =>
      h.owner_id === user.id ||
      h.hotel_admin_id === user.id ||
      (user.hotel_id && h.id === user.hotel_id)
  );
}

const VALID_ORDER_STATUSES = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Completed', 'Cancelled'];

async function resolveAuthoritativeFoodItem(foodId) {
  const rel = db.getFoodItemById(foodId);
  if (rel) return enrichRelationalFoodItem(rel);

  if (isMongoConnected()) {
    try {
      const doc = await FoodItem.findById(foodId).populate('hotel', 'id name city address');
      if (doc) return enrichMongoFoodItem(doc);
    } catch (_) {}
  }
  return null;
}

export function verifyRazorpaySignature({ razorpay_order_id, razorpay_payment_id, razorpay_signature }, keySecret) {
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !keySecret) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(String(razorpay_signature), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function checkRoomBillEligibility(customerId, foodHotelId) {
  if (!customerId || !foodHotelId) {
    return { eligible: false, reason: 'Hotel ID and authenticated customer are required.', booking: null, hotel: null };
  }

  const hotel = db.getHotelById(String(foodHotelId));
  if (!hotel || hotel.status !== 'active') {
    return { eligible: false, reason: 'Hotel is not active.', booking: null, hotel: null };
  }

  if (hotel.room_billing_enabled === false) {
    return { eligible: false, reason: 'Room billing is disabled by this hotel.', booking: null, hotel };
  }

  const customerBookings = db.getBookingsByCustomer(String(customerId));
  const activeMatchingBooking = customerBookings.find((b) => {
    const isSameHotel = String(b.hotel_id) === String(foodHotelId);
    const isActiveStatus = ['confirmed', 'checked_in'].includes(b.booking_status);
    const hasRoom = Boolean(b.room_id);
    const bookingAllowsRoomBill = b.room_bill_enabled !== false;
    return isSameHotel && isActiveStatus && hasRoom && bookingAllowsRoomBill;
  });

  if (!activeMatchingBooking) {
    const hasAnyActiveOtherHotel = customerBookings.some(
      (b) => ['confirmed', 'checked_in'].includes(b.booking_status) && String(b.hotel_id) !== String(foodHotelId)
    );
    return {
      eligible: false,
      reason: hasAnyActiveOtherHotel
        ? 'Your active hotel stay is at a different hotel. Room Bill is only available for your stay hotel.'
        : 'No active confirmed stay found at this hotel.',
      booking: null,
      hotel,
    };
  }

  return {
    eligible: true,
    reason: null,
    booking: activeMatchingBooking,
    hotel,
  };
}

async function validateAndBuildOrderPayload(req) {
  const {
    hotelId: requestedHotelId,
    items,
    customerName,
    customerPhone,
    orderType = 'room_delivery',
    deliveryDetails = {},
    idempotencyKey = null,
  } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('At least one food item is required.');
    err.statusCode = 400;
    throw err;
  }

  const cleanName = String(customerName || req.user.name || '').trim();
  const cleanPhone = String(customerPhone || req.user.phone || '').trim();
  if (!cleanName || !cleanPhone) {
    const err = new Error('Customer name and mobile number are required.');
    err.statusCode = 400;
    throw err;
  }

  if (!['room_delivery', 'pickup'].includes(orderType)) {
    const err = new Error('Invalid order type. Must be room_delivery or pickup.');
    err.statusCode = 400;
    throw err;
  }

  const allFoodBanners = await loadAllFoodBannersForDiscounts();
  const validatedItems = [];
  let resolvedHotelId = requestedHotelId ? String(requestedHotelId) : null;
  let resolvedHotelName = null;
  let originalSubtotal = 0;
  let discountTotal = 0;
  let subtotal = 0;

  for (const entry of items) {
    const foodId = String(entry.foodId || entry.id || entry._id || '');
    const quantity = Math.floor(Number(entry.quantity) || 0);

    if (!foodId || quantity < 1) {
      const err = new Error('Each item must have a valid foodId and quantity >= 1.');
      err.statusCode = 400;
      throw err;
    }

    const dbItem = await resolveAuthoritativeFoodItem(foodId);
    if (!dbItem) {
      const err = new Error(`Food item "${foodId}" was not found.`);
      err.statusCode = 404;
      throw err;
    }

    if (dbItem.isAvailable === false) {
      const err = new Error(`"${dbItem.name}" is currently sold out / unavailable.`);
      err.statusCode = 400;
      throw err;
    }

    const itemHotelId = String(dbItem.hotel_id || dbItem.hotel?.id || dbItem.hotel?._id || '');
    if (!itemHotelId) {
      const err = new Error(`"${dbItem.name}" is missing a hotel association.`);
      err.statusCode = 400;
      throw err;
    }

    if (!resolvedHotelId) {
      resolvedHotelId = itemHotelId;
    } else if (resolvedHotelId !== itemHotelId) {
      const err = new Error('All food items in a single order must belong to the same hotel.');
      err.statusCode = 400;
      throw err;
    }

    if (!resolvedHotelName) {
      const hotelObj = db.getHotelById(resolvedHotelId);
      resolvedHotelName = hotelObj?.name || dbItem.hotelName || dbItem.hotel?.name || 'Partner Hotel';
    }

    const originalUnitPrice = Number(dbItem.price);
    if (!Number.isFinite(originalUnitPrice) || originalUnitPrice < 0) {
      const err = new Error(`Invalid price configured for "${dbItem.name}".`);
      err.statusCode = 400;
      throw err;
    }

    const bestOffer = resolveBestFoodOffer(allFoodBanners, itemHotelId, String(dbItem.id || dbItem._id));
    const unitCalc = calculateDiscountedAmount(originalUnitPrice, bestOffer ? bestOffer.discountPercentage : 0);
    const lineOriginal = Math.round(unitCalc.originalAmount * quantity * 100) / 100;
    const lineDiscount = Math.round(unitCalc.discountAmount * quantity * 100) / 100;
    const lineSubtotal = Math.round(unitCalc.finalAmount * quantity * 100) / 100;

    originalSubtotal = Math.round((originalSubtotal + lineOriginal) * 100) / 100;
    discountTotal = Math.round((discountTotal + lineDiscount) * 100) / 100;
    subtotal = Math.round((subtotal + lineSubtotal) * 100) / 100;

    validatedItems.push({
      foodId: String(dbItem.id || dbItem._id),
      name: dbItem.name,
      originalPrice: unitCalc.originalAmount,
      discountPercentage: unitCalc.discountPercentage,
      discountAmount: unitCalc.discountAmount,
      appliedOfferId: bestOffer ? bestOffer.offerId : null,
      price: unitCalc.finalAmount,
      quantity,
      subtotal: lineSubtotal,
      isVegetarian: typeof dbItem.isVegetarian === 'boolean' ? dbItem.isVegetarian : true,
      image: dbItem.image || dbItem.image_url || '',
    });
  }

  const totalAmount = subtotal;
  const orderId = `FD-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  return {
    orderId,
    customerId: String(req.user.id),
    customerName: cleanName,
    customerPhone: cleanPhone,
    hotelId: resolvedHotelId,
    hotelName: resolvedHotelName || 'Partner Hotel',
    items: validatedItems,
    originalSubtotal,
    discountTotal,
    subtotal,
    taxes: 0,
    totalAmount,
    orderStatus: 'Pending',
    orderType,
    deliveryDetails: {
      roomNumber: String(deliveryDetails?.roomNumber || '').trim(),
      notes: String(deliveryDetails?.notes || '').trim(),
    },
    idempotencyKey: idempotencyKey || null,
  };
}

// GET /api/food/orders/payment-options?hotelId=...
router.get('/orders/payment-options', protect, (req, res) => {
  try {
    const hotelId = req.query.hotelId ? String(req.query.hotelId) : null;
    if (!hotelId) {
      return res.status(400).json({ success: false, message: 'hotelId query parameter is required.' });
    }

    const eligibility = checkRoomBillEligibility(req.user.id, hotelId);
    const paymentMethods = eligibility.eligible ? ['RAZORPAY', 'ROOM_BILL'] : ['RAZORPAY'];

    res.status(200).json({
      success: true,
      paymentMethods,
      roomBillEligible: eligibility.eligible,
      reason: eligibility.reason,
      activeStay: eligibility.eligible
        ? {
            bookingId: eligibility.booking.id,
            bookingCode: eligibility.booking.booking_code,
            hotelId: eligibility.booking.hotel_id,
            hotelName: eligibility.booking.hotel_name,
            roomId: eligibility.booking.room_id,
            roomName: eligibility.booking.room_name,
          }
        : null,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/food/orders/razorpay/create
router.post('/orders/razorpay/create', protect, async (req, res) => {
  try {
    const idempotencyKey = req.body?.idempotencyKey || null;
    if (idempotencyKey) {
      const existing = db.findFoodOrderByIdempotencyKey(req.user.id, idempotencyKey);
      if (existing && existing.paymentMethod === 'RAZORPAY') {
        if (existing.paymentStatus === 'Paid') {
          return res.status(200).json({ success: true, alreadyPaid: true, order: existing });
        }
        if (existing.razorpayOrderId) {
          const { keyId } = getRazorpayCredentials();
          return res.status(200).json({
            success: true,
            duplicate: true,
            order_id: existing.razorpayOrderId,
            key_id: keyId,
            amount_paise: Math.round(existing.totalAmount * 100),
            currency: 'INR',
            foodOrderId: existing.orderId,
            order: existing,
          });
        }
      }
    }

    const basePayload = await validateAndBuildOrderPayload(req);
    const { keyId } = getRazorpayCredentials();
    const razorpay = getRazorpayInstance();
    const amountInPaise = Math.round(basePayload.totalAmount * 100);

    const rzpOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt: `food_${basePayload.orderId}`,
      notes: {
        type: 'food_order',
        foodOrderId: basePayload.orderId,
        hotelId: basePayload.hotelId,
        customerId: basePayload.customerId,
      },
    });

    const orderPayload = {
      ...basePayload,
      paymentMethod: 'RAZORPAY',
      paymentStatus: 'Pending',
      razorpayOrderId: rzpOrder.id,
      razorpayPaymentId: null,
      razorpaySignature: null,
    };

    const savedLocal = db.createFoodOrder(orderPayload);
    if (isMongoConnected()) {
      try {
        await FoodOrder.create(orderPayload);
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB Razorpay create warning:', mongoErr.message);
      }
    }

    res.status(201).json({
      success: true,
      order_id: rzpOrder.id,
      key_id: keyId,
      amount_paise: amountInPaise,
      currency: 'INR',
      foodOrderId: savedLocal.orderId,
      order: savedLocal,
    });
  } catch (error) {
    const formatted = formatRazorpayError(error, 'Food Razorpay order creation');
    res.status(formatted.statusCode).json({
      success: false,
      message: formatted.message,
      error_code: formatted.errorCode,
    });
  }
});

// POST /api/food/orders/razorpay/verify
router.post('/orders/razorpay/verify', protect, async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      foodOrderId,
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Missing Razorpay verification parameters (order_id, payment_id, signature).',
      });
    }

    const order = (foodOrderId && db.getFoodOrderById(foodOrderId)) || db.findFoodOrderByRazorpayOrderId(razorpay_order_id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Food order not found for verification.' });
    }

    if (String(order.customerId) !== String(req.user.id)) {
      return res.status(403).json({ success: false, message: 'Not authorized to verify this food order.' });
    }

    if (order.paymentStatus === 'Paid') {
      return res.status(200).json({ success: true, alreadyPaid: true, order });
    }

    const { keySecret } = getRazorpayCredentials();
    const isValid = verifyRazorpaySignature(
      { razorpay_order_id, razorpay_payment_id, razorpay_signature },
      keySecret
    );

    if (!isValid) {
      db.updateFoodOrder(order.orderId, { paymentStatus: 'Failed' });
      if (isMongoConnected()) {
        try {
          await FoodOrder.findOneAndUpdate({ orderId: order.orderId }, { $set: { paymentStatus: 'Failed' } });
        } catch (_) {}
      }
      return res.status(400).json({
        success: false,
        message: 'Razorpay payment signature verification failed.',
      });
    }

    const updatedOrder = db.updateFoodOrder(order.orderId, {
      paymentStatus: 'Paid',
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (isMongoConnected()) {
      try {
        await FoodOrder.findOneAndUpdate(
          { orderId: order.orderId },
          {
            $set: {
              paymentStatus: 'Paid',
              razorpayPaymentId: razorpay_payment_id,
              razorpaySignature: razorpay_signature,
            },
          }
        );
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB verify update warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, order: updatedOrder });
    notifyPaymentStatus({
      userId: req.user.id,
      foodOrderId: updatedOrder.orderId,
      hotelId: updatedOrder.hotelId,
      amount: updatedOrder.totalAmount,
      success: true,
    });
    notifyFoodOrderStatus(updatedOrder, 'Placed');
    notifyOwnerNewFoodOrder(updatedOrder);
    notifyOwnerPaymentUpdate({
      hotelId: updatedOrder.hotelId,
      foodOrderId: updatedOrder.orderId,
      amount: updatedOrder.totalAmount,
    });
  } catch (error) {
    const formatted = formatRazorpayError(error, 'Food Razorpay order creation');
    res.status(formatted.statusCode).json({
      success: false,
      message: formatted.message,
      error_code: formatted.errorCode,
    });
  }
});

// POST /api/food/orders/room-bill
router.post('/orders/room-bill', protect, async (req, res) => {
  try {
    const basePayload = await validateAndBuildOrderPayload(req);
    const eligibility = checkRoomBillEligibility(req.user.id, basePayload.hotelId);
    if (!eligibility.eligible) {
      return res.status(403).json({ success: false, message: eligibility.reason });
    }

    const result = db.addFoodOrderToBookingRoomBill(eligibility.booking.id, {
      ...basePayload,
      roomNumber: basePayload.deliveryDetails?.roomNumber || eligibility.booking.room_name || '',
    });

    if (!result.duplicate && isMongoConnected()) {
      try {
        await FoodOrder.create(result.order);
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB Room Bill save warning:', mongoErr.message);
      }
    }

    res.status(result.duplicate ? 200 : 201).json({
      success: true,
      duplicate: result.duplicate,
      order: result.order,
      roomBill: result.booking
        ? {
            bookingId: result.booking.id,
            bookingCode: result.booking.booking_code,
            roomName: result.booking.room_name,
            roomBillTotal: result.booking.room_bill_total || result.order.totalAmount,
          }
        : null,
    });
  } catch (error) {
    const formatted = formatRazorpayError(error, 'Food Razorpay order creation');
    res.status(formatted.statusCode).json({
      success: false,
      message: formatted.message,
      error_code: formatted.errorCode,
    });
  }
});

// POST /api/food/orders (Authenticated Customer Place Food Order)
router.post('/orders', protect, async (req, res) => {
  try {
    const paymentMethod = req.body?.paymentMethod || 'RAZORPAY';
    const idempotencyKey = req.body?.idempotencyKey || null;

    if (idempotencyKey) {
      const existingLocal = db.findFoodOrderByIdempotencyKey(req.user.id, idempotencyKey);
      if (existingLocal) {
        return res.status(200).json({ success: true, duplicate: true, order: existingLocal });
      }
    }

    const basePayload = await validateAndBuildOrderPayload(req);

    if (paymentMethod === 'ROOM_BILL') {
      const eligibility = checkRoomBillEligibility(req.user.id, basePayload.hotelId);
      if (!eligibility.eligible) {
        return res.status(403).json({ success: false, message: eligibility.reason });
      }
      const result = db.addFoodOrderToBookingRoomBill(eligibility.booking.id, {
        ...basePayload,
        roomNumber: basePayload.deliveryDetails?.roomNumber || eligibility.booking.room_name || '',
      });
      if (!result.duplicate && isMongoConnected()) {
        try {
          await FoodOrder.create(result.order);
        } catch (_) {}
      }
      if (!result.duplicate) {
        notifyFoodOrderStatus(result.order, 'Placed');
        notifyOwnerNewFoodOrder(result.order);
      }
      return res.status(result.duplicate ? 200 : 201).json({
        success: true,
        duplicate: result.duplicate,
        order: result.order,
      });
    }

    const orderPayload = {
      ...basePayload,
      paymentMethod: 'RAZORPAY',
      paymentStatus: 'Pending',
    };

    const savedLocal = db.createFoodOrder(orderPayload);
    if (isMongoConnected()) {
      try {
        await FoodOrder.create(orderPayload);
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB save warning:', mongoErr.message);
      }
    }

    res.status(201).json({ success: true, order: savedLocal });
    notifyFoodOrderStatus(savedLocal, 'Placed');
    notifyOwnerNewFoodOrder(savedLocal);
  } catch (error) {
    const formatted = formatRazorpayError(error, 'Food Razorpay order creation');
    res.status(formatted.statusCode).json({
      success: false,
      message: formatted.message,
      error_code: formatted.errorCode,
    });
  }
});

// GET /api/food/orders/my (Authenticated Customer Order History)
router.get('/orders/my', protect, async (req, res) => {
  try {
    const localOrders = db.getFoodOrdersByCustomer(req.user.id);
    let orders = localOrders;

    if (isMongoConnected()) {
      try {
        const mongoOrders = await FoodOrder.find({ customerId: String(req.user.id) })
          .sort({ createdAt: -1 })
          .lean();
        if (mongoOrders.length > 0) {
          const seen = new Set(localOrders.map((o) => o.orderId));
          const merged = [...localOrders];
          for (const mo of mongoOrders) {
            if (!seen.has(mo.orderId)) merged.push(mo);
          }
          orders = merged.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        }
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB read warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, count: orders.length, orders });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/food/orders/:orderId (Retrieve single food order / payment status for customer)
router.get('/orders/:orderId', protect, async (req, res) => {
  try {
    let order = db.getFoodOrderById(req.params.orderId);
    if (!order && isMongoConnected()) {
      order = await FoodOrder.findOne({ orderId: req.params.orderId }).lean();
    }
    if (!order) {
      return res.status(404).json({ success: false, message: 'Food order not found.' });
    }
    if (String(order.customerId) !== String(req.user.id)) {
      return res.status(403).json({ success: false, message: 'Not authorized to view this food order.' });
    }
    res.status(200).json({ success: true, order });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

function mapMongoFoodBannerDoc(doc) {
  if (!doc) return null;
  const id = doc.id || String(doc._id);
  return {
    id,
    scope: doc.scope || (doc.hotel_id ? 'hotel' : 'global'),
    hotelId: doc.hotel_id || null,
    title: doc.title || '',
    subtitle: doc.subtitle || '',
    image: doc.image_url || doc.image || '',
    imagePublicId: doc.image_public_id || null,
    offerText: doc.offer_text || doc.offerText || '',
    ctaLabel: doc.cta_label || doc.ctaLabel || '',
    displayOrder: Number(doc.sort_order ?? doc.displayOrder) || 0,
    isActive: doc.is_active !== false,
    isPublished: doc.is_published !== false,
    discountEnabled: Boolean(doc.discount_enabled),
    discountPercentage: clampDiscountPercentage(doc.discount_percentage),
    eligibleFoodIds: Array.isArray(doc.eligible_food_ids) ? doc.eligible_food_ids.filter(Boolean).map(String) : [],
    offerValidFrom: doc.offer_valid_from || null,
    offerValidUntil: doc.offer_valid_until || null,
    createdAt: doc.created_at || doc.createdAt || new Date().toISOString(),
    updatedAt: doc.updated_at || doc.updatedAt || new Date().toISOString(),
  };
}

async function findFoodBannerWithMongoFallback(bannerId) {
  const local = db.getFoodBannerById(bannerId);
  if (local) return { banner: local, fromMongoOnly: false };
  if (!isMongoConnected()) return { banner: null, fromMongoOnly: false };

  try {
    const filter = mongoose.Types.ObjectId.isValid(bannerId)
      ? { banner_type: 'food', $or: [{ id: bannerId }, { _id: bannerId }] }
      : { banner_type: 'food', id: bannerId };
    const doc = await Banner.findOne(filter).lean();
    if (!doc) return { banner: null, fromMongoOnly: false };
    return { banner: mapMongoFoodBannerDoc(doc), fromMongoOnly: true };
  } catch (err) {
    console.warn('[Food Banners] MongoDB lookup warning:', err.message);
    return { banner: null, fromMongoOnly: false };
  }
}

async function mergeFoodBannersWithMongo(localBanners = [], mongoFilter = { banner_type: 'food' }) {
  if (!isMongoConnected()) return localBanners;
  try {
    const mongoDocs = await Banner.find(mongoFilter).lean();
    if (mongoDocs.length === 0) return localBanners;
    const map = new Map();
    localBanners.forEach((b) => map.set(String(b.id), b));
    mongoDocs.forEach((doc) => {
      const mapped = mapMongoFoodBannerDoc(doc);
      if (mapped) map.set(String(mapped.id), mapped);
    });
    return Array.from(map.values()).sort(
      (a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0)
    );
  } catch (err) {
    console.warn('[Food Banners] MongoDB merge warning:', err.message);
    return localBanners;
  }
}

// Global Food Banner Admin Routes (Super Admin / Admin)
globalFoodBannerRouter.get('/', async (req, res) => {
  try {
    const localBanners = db.getFoodBanners(null, 'global');
    const banners = await mergeFoodBannersWithMongo(localBanners, { banner_type: 'food', scope: 'global' });
    res.status(200).json({ success: true, count: banners.length, banners });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

globalFoodBannerRouter.post('/', async (req, res) => {
  try {
    const image = String(req.body.image || req.body.image_url || '').trim();
    if (!image) {
      return res.status(400).json({ success: false, message: 'Banner image is required.' });
    }

    const created = db.createFoodBanner({
      scope: 'global',
      hotelId: null,
      title: req.body.title,
      subtitle: req.body.subtitle,
      image,
      imagePublicId: req.body.imagePublicId || req.body.image_public_id || null,
      offerText: req.body.offerText || req.body.offer_text,
      ctaLabel: req.body.ctaLabel || req.body.cta_label,
      displayOrder: req.body.displayOrder ?? req.body.sort_order ?? 0,
      isActive: req.body.isActive ?? req.body.is_active ?? true,
      discountEnabled: req.body.discountEnabled ?? req.body.discount_enabled ?? false,
      discountPercentage: clampDiscountPercentage(req.body.discountPercentage ?? req.body.discount_percentage),
      eligibleFoodIds: req.body.eligibleFoodIds ?? req.body.eligible_food_ids ?? [],
      offerValidFrom: req.body.offerValidFrom ?? req.body.offer_valid_from ?? null,
      offerValidUntil: req.body.offerValidUntil ?? req.body.offer_valid_until ?? null,
    });

    if (isMongoConnected()) {
      try {
        await Banner.create({
          id: created.id,
          hotel_id: null,
          banner_type: 'food',
          scope: 'global',
          title: created.title,
          subtitle: created.subtitle,
          offer_text: created.offerText,
          cta_label: created.ctaLabel,
          image_url: created.image,
          image_public_id: created.imagePublicId,
          sort_order: created.displayOrder,
          is_active: created.isActive,
          discount_enabled: created.discountEnabled,
          discount_percentage: created.discountPercentage,
          eligible_food_ids: created.eligibleFoodIds,
          offer_valid_from: created.offerValidFrom ? new Date(created.offerValidFrom) : null,
          offer_valid_until: created.offerValidUntil ? new Date(created.offerValidUntil) : null,
        });
      } catch (mongoErr) {
        console.warn('[Global Food Banners] MongoDB create warning:', mongoErr.message);
      }
    }

    res.status(201).json({ success: true, banner: created });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

globalFoodBannerRouter.put('/:bannerId', async (req, res) => {
  try {
    const { banner: existing, fromMongoOnly } = await findFoodBannerWithMongoFallback(req.params.bannerId);
    if (!existing || existing.scope !== 'global') {
      return res.status(404).json({ success: false, message: 'Global food banner not found' });
    }

    if (fromMongoOnly) {
      db.transaction((data) => {
        if (!Array.isArray(data.food_banners)) data.food_banners = [];
        if (!data.food_banners.some((b) => String(b.id) === String(existing.id))) {
          data.food_banners.push(existing);
        }
      });
    }

    const updated = db.updateFoodBanner(existing.id, {
      title: req.body.title,
      subtitle: req.body.subtitle,
      image: req.body.image ?? req.body.image_url,
      imagePublicId: req.body.imagePublicId ?? req.body.image_public_id,
      offerText: req.body.offerText ?? req.body.offer_text,
      ctaLabel: req.body.ctaLabel ?? req.body.cta_label,
      displayOrder: req.body.displayOrder ?? req.body.sort_order,
      isActive: req.body.isActive ?? req.body.is_active,
      discountEnabled: req.body.discountEnabled ?? req.body.discount_enabled,
      discountPercentage: req.body.discountPercentage !== undefined || req.body.discount_percentage !== undefined
        ? clampDiscountPercentage(req.body.discountPercentage ?? req.body.discount_percentage)
        : undefined,
      eligibleFoodIds: req.body.eligibleFoodIds ?? req.body.eligible_food_ids,
      offerValidFrom: req.body.offerValidFrom ?? req.body.offer_valid_from,
      offerValidUntil: req.body.offerValidUntil ?? req.body.offer_valid_until,
    });

    if (isMongoConnected()) {
      try {
        await Banner.findOneAndUpdate(
          { id: existing.id },
          {
            $set: {
              banner_type: 'food',
              scope: 'global',
              hotel_id: null,
              title: updated.title,
              subtitle: updated.subtitle,
              offer_text: updated.offerText,
              cta_label: updated.ctaLabel,
              image_url: updated.image,
              image_public_id: updated.imagePublicId,
              sort_order: updated.displayOrder,
              is_active: updated.isActive,
              discount_enabled: Boolean(updated.discountEnabled),
              discount_percentage: clampDiscountPercentage(updated.discountPercentage),
              eligible_food_ids: Array.isArray(updated.eligibleFoodIds) ? updated.eligibleFoodIds : [],
              offer_valid_from: updated.offerValidFrom ? new Date(updated.offerValidFrom) : null,
              offer_valid_until: updated.offerValidUntil ? new Date(updated.offerValidUntil) : null,
            },
          },
          { upsert: true, returnDocument: 'after' }
        );
      } catch (mongoErr) {
        console.warn('[Global Food Banners] MongoDB update warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, banner: updated });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

globalFoodBannerRouter.delete('/:bannerId', async (req, res) => {
  try {
    const { banner: existing, fromMongoOnly } = await findFoodBannerWithMongoFallback(req.params.bannerId);
    if (!existing || existing.scope !== 'global') {
      return res.status(404).json({ success: false, message: 'Global food banner not found' });
    }

    if (!fromMongoOnly) {
      db.deleteFoodBanner(existing.id);
    }

    if (isMongoConnected()) {
      try {
        await Banner.deleteOne({ id: existing.id });
      } catch (mongoErr) {
        console.warn('[Global Food Banners] MongoDB delete warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.use('/admin/global-banners', globalFoodBannerRouter);

// Admin Routes for their own hotel
router.use(protect);
router.use(restrictTo('hotel_admin', 'owner'));

// GET /api/food/admin/banners
router.get('/admin/banners', async (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }
    const hotelIds = Array.from(new Set(hotels.map((h) => String(h.id))));
    const hotelIdSet = new Set(hotelIds);
    const localBanners = db
      .getFoodBanners()
      .filter((b) => hotelIdSet.has(String(b.hotelId)));
    const banners = await mergeFoodBannersWithMongo(localBanners, {
      banner_type: 'food',
      hotel_id: { $in: hotelIds },
    });
    res.status(200).json({ success: true, count: banners.length, banners });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/food/admin/banners
router.post('/admin/banners', async (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }

    const targetHotelId = String(req.body.hotelId || req.body.hotel_id || hotels[0].id);
    if (!hotels.some((h) => String(h.id) === targetHotelId)) {
      return res.status(403).json({ success: false, message: 'Not authorized for this hotel' });
    }

    const image = String(req.body.image || req.body.image_url || '').trim();
    if (!image) {
      return res.status(400).json({ success: false, message: 'Banner image is required.' });
    }

    const created = db.createFoodBanner({
      hotelId: targetHotelId,
      title: req.body.title,
      subtitle: req.body.subtitle,
      image,
      imagePublicId: req.body.imagePublicId || req.body.image_public_id || null,
      offerText: req.body.offerText || req.body.offer_text,
      ctaLabel: req.body.ctaLabel || req.body.cta_label,
      displayOrder: req.body.displayOrder ?? req.body.sort_order ?? 0,
      isActive: req.body.isActive ?? req.body.is_active ?? true,
      isPublished: req.body.isPublished ?? req.body.is_published ?? true,
      discountEnabled: req.body.discountEnabled ?? req.body.discount_enabled ?? false,
      discountPercentage: clampDiscountPercentage(req.body.discountPercentage ?? req.body.discount_percentage),
      eligibleFoodIds: req.body.eligibleFoodIds ?? req.body.eligible_food_ids ?? [],
      offerValidFrom: req.body.offerValidFrom ?? req.body.offer_valid_from ?? null,
      offerValidUntil: req.body.offerValidUntil ?? req.body.offer_valid_until ?? null,
    });

    if (isMongoConnected()) {
      try {
        await Banner.create({
          id: created.id,
          hotel_id: created.hotelId,
          banner_type: 'food',
          title: created.title,
          subtitle: created.subtitle,
          offer_text: created.offerText,
          cta_label: created.ctaLabel,
          image_url: created.image,
          image_public_id: created.imagePublicId,
          sort_order: created.displayOrder,
          is_active: created.isActive,
          is_published: created.isPublished,
          discount_enabled: created.discountEnabled,
          discount_percentage: created.discountPercentage,
          eligible_food_ids: created.eligibleFoodIds,
          offer_valid_from: created.offerValidFrom ? new Date(created.offerValidFrom) : null,
          offer_valid_until: created.offerValidUntil ? new Date(created.offerValidUntil) : null,
        });
      } catch (mongoErr) {
        console.warn('[Food Banners] MongoDB create warning:', mongoErr.message);
      }
    }

    res.status(201).json({ success: true, banner: created });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// PUT /api/food/admin/banners/:bannerId
router.put('/admin/banners/:bannerId', async (req, res) => {
  try {
    const { banner: existing, fromMongoOnly } = await findFoodBannerWithMongoFallback(req.params.bannerId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Food banner not found' });
    }

    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.some((h) => String(h.id) === String(existing.hotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this food banner' });
    }

    if (fromMongoOnly) {
      db.transaction((data) => {
        if (!Array.isArray(data.food_banners)) data.food_banners = [];
        if (!data.food_banners.some((b) => String(b.id) === String(existing.id))) {
          data.food_banners.push(existing);
        }
      });
    }

    const updated = db.updateFoodBanner(existing.id, {
      title: req.body.title,
      subtitle: req.body.subtitle,
      image: req.body.image ?? req.body.image_url,
      imagePublicId: req.body.imagePublicId ?? req.body.image_public_id,
      offerText: req.body.offerText ?? req.body.offer_text,
      ctaLabel: req.body.ctaLabel ?? req.body.cta_label,
      displayOrder: req.body.displayOrder ?? req.body.sort_order,
      isActive: req.body.isActive ?? req.body.is_active,
      isPublished: req.body.isPublished ?? req.body.is_published,
      discountEnabled: req.body.discountEnabled ?? req.body.discount_enabled,
      discountPercentage: req.body.discountPercentage !== undefined || req.body.discount_percentage !== undefined
        ? clampDiscountPercentage(req.body.discountPercentage ?? req.body.discount_percentage)
        : undefined,
      eligibleFoodIds: req.body.eligibleFoodIds ?? req.body.eligible_food_ids,
      offerValidFrom: req.body.offerValidFrom ?? req.body.offer_valid_from,
      offerValidUntil: req.body.offerValidUntil ?? req.body.offer_valid_until,
    });

    if (isMongoConnected()) {
      try {
        await Banner.findOneAndUpdate(
          { id: existing.id },
          {
            $set: {
              banner_type: 'food',
              hotel_id: existing.hotelId,
              title: updated.title,
              subtitle: updated.subtitle,
              offer_text: updated.offerText,
              cta_label: updated.ctaLabel,
              image_url: updated.image,
              image_public_id: updated.imagePublicId,
              sort_order: updated.displayOrder,
              is_active: updated.isActive,
              is_published: updated.isPublished,
              discount_enabled: Boolean(updated.discountEnabled),
              discount_percentage: clampDiscountPercentage(updated.discountPercentage),
              eligible_food_ids: Array.isArray(updated.eligibleFoodIds) ? updated.eligibleFoodIds : [],
              offer_valid_from: updated.offerValidFrom ? new Date(updated.offerValidFrom) : null,
              offer_valid_until: updated.offerValidUntil ? new Date(updated.offerValidUntil) : null,
            },
          },
          { upsert: true, returnDocument: 'after' }
        );
      } catch (mongoErr) {
        console.warn('[Food Banners] MongoDB update warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, banner: updated });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// DELETE /api/food/admin/banners/:bannerId
router.delete('/admin/banners/:bannerId', async (req, res) => {
  try {
    const { banner: existing, fromMongoOnly } = await findFoodBannerWithMongoFallback(req.params.bannerId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Food banner not found' });
    }

    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.some((h) => String(h.id) === String(existing.hotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this food banner' });
    }

    if (!fromMongoOnly) {
      db.deleteFoodBanner(existing.id);
    }

    if (isMongoConnected()) {
      try {
        await Banner.deleteOne({ id: existing.id });
      } catch (mongoErr) {
        console.warn('[Food Banners] MongoDB delete warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Admin Routes for their own hotel - Food Items & Orders

// GET /api/food/admin/room-billing
router.get('/admin/room-billing', (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }
    const hotel = hotels[0];
    res.status(200).json({
      success: true,
      hotel_id: hotel.id,
      room_billing_enabled: hotel.room_billing_enabled !== false,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/food/admin/room-billing
router.put('/admin/room-billing', (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }
    const enabled = Boolean(req.body.room_billing_enabled);
    const targetId = req.body.hotel_id || hotels[0].id;
    if (!hotels.some((h) => h.id === String(targetId))) {
      return res.status(403).json({ success: false, message: 'Not authorized for this hotel' });
    }
    db.transaction((data) => {
      const h = (data.hotels || []).find((x) => x.id === String(targetId));
      if (h) h.room_billing_enabled = enabled;
    });
    res.status(200).json({
      success: true,
      hotel_id: targetId,
      room_billing_enabled: enabled,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/food/admin/orders (Incoming Food Orders for Hotel Admin's Hotel)
router.get('/admin/orders', async (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }
    const hotelIds = new Set(hotels.map((h) => String(h.id)));
    const orders = db
      .getFoodOrders()
      .filter((o) => hotelIds.has(String(o.hotelId)))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    res.status(200).json({ success: true, count: orders.length, orders });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PATCH / PUT /api/food/admin/orders/:orderId/status
async function handleUpdateOrderStatus(req, res) {
  try {
    const status = req.body.orderStatus || req.body.status;
    if (!VALID_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid order status. Allowed: ${VALID_ORDER_STATUSES.join(', ')}`,
      });
    }

    const existing = db.getFoodOrderById(req.params.orderId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Food order not found' });
    }

    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.some((h) => String(h.id) === String(existing.hotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this food order' });
    }

    const updated = db.updateFoodOrderStatus(req.params.orderId, status);

    if (isMongoConnected()) {
      try {
        await FoodOrder.findOneAndUpdate(
          { orderId: existing.orderId },
          { $set: { orderStatus: status } }
        );
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB status update warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, order: updated });
    notifyFoodOrderStatus(updated, status);
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
}

router.patch('/admin/orders/:orderId/status', handleUpdateOrderStatus);
router.put('/admin/orders/:orderId/status', handleUpdateOrderStatus);

// Get all food items for the admin's hotel
router.get('/admin/my-food', async (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }
    const hotelIds = new Set(hotels.map((h) => h.id));
    const foodItems = db
      .getFoodItems()
      .filter((item) => hotelIds.has(item.hotel_id || item.hotel))
      .sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0))
      .map(enrichRelationalFoodItem);

    res.status(200).json({ success: true, count: foodItems.length, data: foodItems });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Add food item
router.post('/admin', async (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }

    const hotelId = req.body.hotel_id || req.body.hotel || hotels[0].id;
    if (!hotels.some((h) => h.id === String(hotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized for this hotel' });
    }

    if (!req.body.name || req.body.price === undefined || req.body.price === null || req.body.price === '') {
      return res.status(400).json({ success: false, message: 'Food name and price are required' });
    }

    const newFood = db.createFoodItem({
      ...req.body,
      hotel_id: hotelId,
    });

    await persistModelUpsert(FoodItem, { id: newFood.id }, newFood);

    res.status(201).json({ success: true, data: enrichRelationalFoodItem(newFood) });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Update food item
router.put('/admin/:id', async (req, res) => {
  try {
    const foodItem = db.getFoodItemById(req.params.id);
    if (!foodItem) {
      return res.status(404).json({ success: false, message: 'Food item not found' });
    }

    const hotels = getAuthorizedHotelsForUser(req.user);
    const itemHotelId = foodItem.hotel_id || foodItem.hotel;
    if (!hotels.some((h) => h.id === String(itemHotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this food item' });
    }

    const { hotel_id: _ignoreHotelId, hotel: _ignoreHotel, ...safeUpdates } = req.body;
    const updated = db.updateFoodItem(req.params.id, safeUpdates);
    if (updated) {
      await persistModelUpsert(FoodItem, { id: updated.id }, updated);
    }
    res.status(200).json({ success: true, data: enrichRelationalFoodItem(updated) });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Delete food item
router.delete('/admin/:id', async (req, res) => {
  try {
    const foodItem = db.getFoodItemById(req.params.id);
    if (!foodItem) {
      return res.status(404).json({ success: false, message: 'Food item not found' });
    }

    const hotels = getAuthorizedHotelsForUser(req.user);
    const itemHotelId = foodItem.hotel_id || foodItem.hotel;
    if (!hotels.some((h) => h.id === String(itemHotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this food item' });
    }

    db.deleteFoodItem(req.params.id);
    await persistModelDelete(FoodItem, { id: foodItem.id || req.params.id });
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

export default router;
