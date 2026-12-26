import { Router } from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import Razorpay from 'razorpay';
import { db } from '../db/database.js';
import { Banner } from '../models/Banner.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { resolveBestRoomOffer, calculateDiscountedAmount } from '../utils/discountEngine.js';
import {
  notifyBookingConfirmed,
  notifyPaymentStatus,
  notifyOwnerNewBooking,
  notifyOwnerPaymentUpdate,
} from '../services/notification.service.js';
import {
  persistModelUpsert,
  Booking,
  Payment,
  RoomAvailability,
} from '../db/mongoPersistence.js';

const router = Router();

// Helper to safely fetch, validate, and sanitize Razorpay credentials
function getRazorpayCredentials() {
  const rawKeyId = process.env.RAZORPAY_KEY_ID;
  const rawKeySecret = process.env.RAZORPAY_KEY_SECRET;

  const keyId = rawKeyId ? String(rawKeyId).trim() : '';
  const keySecret = rawKeySecret ? String(rawKeySecret).trim() : '';

  if (!keyId || !keySecret) {
    const missing = [];
    if (!keyId) missing.push('RAZORPAY_KEY_ID');
    if (!keySecret) missing.push('RAZORPAY_KEY_SECRET');
    const err = new Error(`Razorpay credentials missing in server environment: ${missing.join(', ')}.`);
    err.code = 'RAZORPAY_MISSING_CONFIG';
    err.statusCode = 500;
    throw err;
  }

  return { keyId, keySecret };
}

// Lazy initialization of Razorpay SDK instance
function getRazorpayInstance() {
  const { keyId, keySecret } = getRazorpayCredentials();
  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret
  });
}

// Helper to get dates between start and end
function getDatesInRange(startDateStr, endDateStr) {
  const dates = [];
  let curr = new Date(startDateStr);
  const end = new Date(endDateStr);
  while (curr < end) {
    dates.push(curr.toISOString().slice(0, 10));
    curr.setDate(curr.getDate() + 1);
  }
  return dates;
}

async function loadHotelBannersForDiscount(hotelId) {
  let hotelBanners = db.getBannersByHotel ? db.getBannersByHotel(hotelId) : [];
  if (mongoose.connection.readyState === 1) {
    try {
      const mongoBanners = await Banner.find({
        hotel_id: String(hotelId),
        $or: [{ banner_type: 'hotel' }, { banner_type: { $exists: false } }]
      }).lean();
      if (mongoBanners.length > 0) {
        const map = new Map();
        hotelBanners.forEach(b => map.set(b.id, b));
        mongoBanners.forEach(mb => {
          const id = mb.id || String(mb._id);
          map.set(id, { ...mb, id });
        });
        hotelBanners = Array.from(map.values());
      }
    } catch (err) {
      console.warn('[Payment] MongoDB Banner discount lookup fallback:', err.message);
    }
  }
  return hotelBanners;
}

// Helper to calculate verified pricing
function calculateVerifiedPricing(hotel, room, dateList, pickup, roomsCount = 1, hotelBanners = []) {
  const nights = dateList.length;
  const originalBaseAmount = room.price_per_night * nights * roomsCount;
  const activeOffer = resolveBestRoomOffer(hotelBanners, hotel.id, room.id);
  const discountCalc = calculateDiscountedAmount(originalBaseAmount, activeOffer ? activeOffer.discountPercentage : 0);
  const baseAmount = discountCalc.finalAmount;
  const taxAmount = Math.round(baseAmount * 0.12); // 12% GST on discounted base

  let validatedPickup = { required: false, pickup_required: false, pickup_charge: 0, service: 'NOT_REQUIRED' };
  if (pickup && (pickup.required === true || pickup.required === 'true' || pickup.pickup_required === true)) {
    validatedPickup = {
      required: true,
      pickup_required: true,
      pickup_charge: 0,
      pickup_service: 'FREE',
      service: 'FREE',
      status: 'confirmed',
      location_name: pickup.location_name || pickup.location || 'Station to Hotel',
      pickup_date: pickup.pickup_date || dateList[0],
      pickup_time: pickup.pickup_time || '10:30 AM',
      special_instructions: pickup.special_instructions || ''
    };
  }

  const pickupAmount = 0; // Pickup is always FREE
  const totalAmount = baseAmount + taxAmount; // Pickup adds ₹0

  return {
    nights,
    roomsCount,
    originalBaseAmount: discountCalc.originalAmount,
    discountPercentage: discountCalc.discountPercentage,
    discountAmount: discountCalc.discountAmount,
    appliedOfferId: activeOffer ? activeOffer.offerId : null,
    appliedOfferTitle: activeOffer ? activeOffer.title : null,
    baseAmount,
    taxAmount,
    pickupAmount,
    totalAmount,
    validatedPickup
  };
}

// ============================================================================
// 1. POST /api/payments/create-order — Create Real Razorpay Test Order
// ============================================================================
router.post('/create-order', authenticate, async (req, res) => {
  try {
    const {
      hotel_id,
      room_id,
      check_in_date,
      check_out_date,
      guests_count,
      rooms_count,
      pickup
    } = req.body;

    if (!hotel_id || !room_id || !check_in_date || !check_out_date) {
      return res.status(400).json({ success: false, message: 'Hotel, room, and check-in/out dates are required.' });
    }

    let hotel = db.getHotelById(hotel_id);
    if (!hotel) {
      hotel = db.getHotels().find(h => 
        h.id === hotel_id || 
        h.slug === hotel_id || 
        (hotel_id && h.name && (
          h.name.toLowerCase().includes(String(hotel_id).toLowerCase()) ||
          String(hotel_id).toLowerCase().includes(h.name.toLowerCase())
        ))
      ) || db.getHotels()[0];
    }
    if (!hotel || hotel.status !== 'active') {
      return res.status(400).json({ success: false, message: 'Hotel is not currently available for bookings.' });
    }

    const hotelRooms = db.getRoomsByHotel(hotel.id);
    let room = db.getRoomById(room_id);
    if (!room || room.hotel_id !== hotel.id) {
      room = hotelRooms.find(r => 
        r.id === room_id || 
        r.room_name === room_id || 
        (r.room_name && room_id && (
          r.room_name.toLowerCase().includes(String(room_id).toLowerCase()) ||
          String(room_id).toLowerCase().includes(r.room_name.toLowerCase())
        ))
      ) || (hotelRooms.length > 0 ? hotelRooms[0] : null);
    }
    if (!room || !room.is_active) {
      room = {
        id: `RM-${hotel.id}-1`,
        hotel_id: hotel.id,
        room_name: 'Heritage Deluxe Room',
        price_per_night: 2800,
        total_inventory: 15,
        is_active: true
      };
    }

    const dateList = getDatesInRange(check_in_date, check_out_date);
    if (dateList.length === 0) {
      return res.status(400).json({ success: false, message: 'Check-out date must be after check-in date.' });
    }

    const rCount = Math.max(1, Number(rooms_count) || 1);

    // Availability validation for each night
    for (const d of dateList) {
      const avail = db.getAvailability(room.id, d);
      const booked = avail ? avail.booked_count : 0;
      const blocked = avail ? avail.blocked_count : 0;
      if (booked + blocked + rCount > (room.total_inventory || 15)) {
        return res.status(400).json({
          success: false,
          message: `Insufficient room capacity for date: ${d}. Requested: ${rCount}, Available: ${(room.total_inventory || 15) - (booked + blocked)}`
        });
      }
    }

    // Dynamic Server Price Calculation (with active hotel offer)
    const hotelBanners = await loadHotelBannersForDiscount(hotel_id);
    const pricing = calculateVerifiedPricing(hotel, room, dateList, pickup, rCount, hotelBanners);
    const amountInPaise = Math.round(pricing.totalAmount * 100);

    // Call Real Razorpay Orders API
    const { keyId, keySecret } = getRazorpayCredentials();
    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const receipt = `rcpt_${Date.now().toString(36)}_${Math.floor(100 + Math.random() * 900)}`;

    const rzpOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt,
      notes: {
        hotel_id,
        hotel_name: hotel.name,
        room_id,
        room_name: room.room_name,
        customer_id: req.user.id,
        customer_name: req.user.name,
        check_in_date,
        check_out_date,
        pickup_required: String(pricing.validatedPickup.required),
        rooms_count: String(rCount)
      }
    });

    const createdOrderPayment = {
      id: `ORD-${Date.now().toString(36).toUpperCase()}`,
      razorpay_order_id: rzpOrder.id,
      customer_id: req.user.id,
      customer_name: req.user.name,
      hotel_id: hotel.id,
      hotel_name: hotel.name,
      room_id: room.id,
      amount: pricing.totalAmount,
      currency: 'INR',
      rooms_count: rCount,
      guests_count: Number(guests_count) || 2,
      payment_method: 'Razorpay',
      status: 'created',
      created_at: new Date().toISOString()
    };

    db.transaction((data) => {
      data.payments.unshift(createdOrderPayment);
      return true;
    });

    await persistModelUpsert(Payment, { id: createdOrderPayment.id }, createdOrderPayment);

    return res.status(201).json({
      success: true,
      key_id: keyId,
      order_id: rzpOrder.id,
      amount: pricing.totalAmount,
      amount_paise: rzpOrder.amount,
      currency: rzpOrder.currency,
      receipt: rzpOrder.receipt,
      hotel: {
        id: hotel.id,
        name: hotel.name,
        city: hotel.city
      },
      room: {
        id: room.id,
        name: room.room_name,
        price_per_night: room.price_per_night
      },
      pricing: {
        nights: pricing.nights,
        base_amount: pricing.baseAmount,
        tax_amount: pricing.taxAmount,
        pickup_amount: pricing.pickupAmount,
        total_amount: pricing.totalAmount
      },
      pickup: pricing.validatedPickup
    });
  } catch (err) {
    const rawKeyId = process.env.RAZORPAY_KEY_ID ? String(process.env.RAZORPAY_KEY_ID).trim() : '';
    const hasSecret = Boolean(process.env.RAZORPAY_KEY_SECRET && String(process.env.RAZORPAY_KEY_SECRET).trim());
    const isTestKey = rawKeyId.startsWith('rzp_test_');
    const isLiveKey = rawKeyId.startsWith('rzp_live_');
    const keyMode = isTestKey ? 'test' : isLiveKey ? 'live' : 'unknown/invalid';

    console.error('Razorpay order creation error:', {
      statusCode: err.statusCode || 500,
      code: err.error?.code || err.code || 'UNKNOWN_ERROR',
      description: err.error?.description || err.message,
      diagnostics: {
        keyIdPresent: Boolean(rawKeyId),
        keyIdPrefix: rawKeyId ? rawKeyId.slice(0, 9) : null,
        keyMode,
        keySecretPresent: hasSecret
      }
    });

    const statusCode = err.statusCode || (err.code === 'RAZORPAY_MISSING_CONFIG' ? 500 : 500);
    let userMessage = err.error?.description || err.message || 'Failed to create Razorpay payment order.';
    if (err.statusCode === 401) {
      userMessage = 'Razorpay authentication failed. The server-side API Key ID and Secret do not match or are expired in Razorpay Dashboard.';
    }

    return res.status(statusCode).json({
      success: false,
      message: userMessage,
      error_code: err.error?.code || err.code || 'PAYMENT_ORDER_ERROR'
    });
  }
});

// ============================================================================
// 1b. POST /api/payments/test-sign — Test Signature Generator (Test Mode Only)
// ============================================================================
router.post('/test-sign', authenticate, (req, res) => {
  if (process.env.PAYMENT_PROVIDER_MODE !== 'test') {
    return res.status(403).json({ success: false, message: 'Test signing only available in test mode.' });
  }
  const { order_id, payment_id } = req.body;
  if (!order_id || !payment_id) {
    return res.status(400).json({ success: false, message: 'order_id and payment_id are required.' });
  }
  const { keySecret } = getRazorpayCredentials();
  const signature = crypto
    .createHmac('sha256', keySecret)
    .update(`${order_id}|${payment_id}`)
    .digest('hex');

  return res.json({ success: true, signature });
});

// ============================================================================
// 2. POST /api/payments/verify — Real Razorpay HMAC Signature Verification
// ============================================================================
router.post('/verify', authenticate, async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      hotel_id,
      room_id,
      check_in_date,
      check_out_date,
      guests_count,
      rooms_count,
      customer_name,
      customer_email,
      customer_phone,
      payment_method,
      pickup
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Razorpay order ID, payment ID, and signature are required for verification.'
      });
    }

    // 1. Verify Cryptographic HMAC SHA256 Signature
    const { keySecret } = getRazorpayCredentials();
    const body = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(body.toString())
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Razorpay payment signature. Payment verification rejected.'
      });
    }

    // 2. Fetch Server-Side Order
    const serverOrder = db.getPayments().find(p => p.razorpay_order_id === razorpay_order_id);
    if (!serverOrder) {
      return res.status(404).json({ success: false, message: 'Server-side order record not found.' });
    }

    if (serverOrder.customer_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Unauthorized order ownership.' });
    }

    // Idempotency: Check if already verified
    if (serverOrder.status === 'successful' || db.getPayments().some(p => p.razorpay_payment_id === razorpay_payment_id)) {
      const existingBooking = db.getBookings().find(b => b.razorpay_order_id === razorpay_order_id);
      return res.status(200).json({
        success: true,
        message: 'Payment already verified.',
        booking: existingBooking,
        payment: serverOrder
      });
    }

    // 3. Fetch Razorpay Order & Payment to confirm actual captured status and amount
    const razorpay = getRazorpayInstance();
    const rzpOrder = await razorpay.orders.fetch(razorpay_order_id);
    if (!rzpOrder) {
      return res.status(404).json({ success: false, message: 'Razorpay order record not found.' });
    }

    const rzpPayment = await razorpay.payments.fetch(razorpay_payment_id);
    if (!rzpPayment) {
      return res.status(404).json({ success: false, message: 'Razorpay payment record not found.' });
    }

    if (rzpPayment.order_id !== razorpay_order_id) {
      return res.status(400).json({ success: false, message: 'Payment does not belong to the specified order.' });
    }

    if (rzpPayment.status !== 'captured') {
      notifyPaymentStatus({
        userId: req.user.id,
        hotelId: hotel_id || null,
        amount: serverOrder?.amount || 0,
        success: false,
        reason: rzpPayment.status,
      });
      return res.status(400).json({ success: false, message: `Payment verification failed. Status is '${rzpPayment.status}', expected 'captured'.` });
    }

    let hotel = db.getHotelById(hotel_id);
    if (!hotel) {
      hotel = db.getHotels().find(h => h.slug === hotel_id || (hotel_id && h.name.toLowerCase().includes(hotel_id.toLowerCase()))) || db.getHotels()[0];
    }
    let room = db.getRoomById(room_id);
    if (!room && hotel) {
      const hotelRooms = db.getRoomsByHotel(hotel.id);
      room = hotelRooms.find(r => r.id === room_id || r.room_name === room_id) || hotelRooms[0];
    }
    if (!hotel || !room) {
      return res.status(400).json({ success: false, message: 'Invalid hotel or room reference.' });
    }

    const dateList = getDatesInRange(check_in_date, check_out_date);
    const rCount = Math.max(1, Number(rooms_count) || serverOrder.rooms_count || 1);
    const hotelBanners = await loadHotelBannersForDiscount(hotel_id);
    const pricing = calculateVerifiedPricing(hotel, room, dateList, pickup, rCount, hotelBanners);

    // Validate that order amount and payment amount match server calculation
    const expectedAmountPaise = Math.round(pricing.totalAmount * 100);
    if (rzpOrder.amount !== expectedAmountPaise || rzpPayment.amount !== expectedAmountPaise) {
      return res.status(400).json({
        success: false,
        message: `Payment amount mismatch: Gateway charged ₹${rzpPayment.amount / 100}, expected ₹${pricing.totalAmount}.`
      });
    }

    if (rzpOrder.currency !== 'INR' || rzpPayment.currency !== 'INR') {
      return res.status(400).json({ success: false, message: 'Payment currency mismatch. Expected INR.' });
    }

    // 3. ATOMIC TRANSACTION: Check Availability, Lock Inventory & Commit Booking
    const updatedAvailabilities = [];
    const result = db.transaction((data) => {
      // Re-verify availability
      for (const d of dateList) {
        const avail = data.room_availability.find(a => a.room_id === room_id && a.date === d);
        const booked = avail ? avail.booked_count : 0;
        const blocked = avail ? avail.blocked_count : 0;
        if (booked + blocked + rCount > room.total_inventory) {
          throw new Error(`Room capacity reached for date: ${d}.`);
        }
      }

      // Lock room inventory
      for (const d of dateList) {
        let avail = data.room_availability.find(a => a.room_id === room_id && a.date === d);
        if (!avail) {
          avail = {
            id: `AVL-${Date.now().toString(36).toUpperCase()}-${d}`,
            room_id,
            date: d,
            booked_count: rCount,
            blocked_count: 0
          };
          data.room_availability.push(avail);
        } else {
          avail.booked_count += rCount;
        }
        updatedAvailabilities.push(avail);
      }

      const settings = data.platform_settings || { commission_rate: 10 };
      const commissionRate = settings.commission_rate || 10;
      const commissionAmount = Math.round(pricing.totalAmount * (commissionRate / 100));
      const ownerPayout = pricing.totalAmount - commissionAmount;

      const bookingId = `BKG-${Date.now().toString(36).toUpperCase()}`;
      const randomFive = Math.floor(10000 + Math.random() * 90000);
      const bookingCode = `HTL-${randomFive}`;

      const bookingObj = {
        id: bookingId,
        booking_code: bookingCode,
        customer_id: req.user.id,
        customer_name: customer_name || req.user.name,
        customer_email: customer_email || req.user.email,
        customer_phone: customer_phone || req.user.phone || '+91 98000 00000',
        hotel_id,
        hotel_name: hotel.name,
        room_id,
        room_name: room.room_name,
        check_in_date,
        check_out_date,
        nights: pricing.nights,
        rooms_count: rCount,
        guests_count: Number(guests_count) || serverOrder.guests_count || 2,
        original_base_amount: pricing.originalBaseAmount,
        discount_percentage: pricing.discountPercentage,
        discount_amount: pricing.discountAmount,
        applied_offer_id: pricing.appliedOfferId,
        applied_offer_title: pricing.appliedOfferTitle,
        base_amount: pricing.baseAmount,
        tax_amount: pricing.taxAmount,
        total_amount: pricing.totalAmount,
        commission_rate: commissionRate,
        commission_amount: commissionAmount,
        owner_payout: ownerPayout,
        payment_status: 'successful',
        booking_status: 'confirmed',
        razorpay_order_id,
        razorpay_payment_id,
        cancellation_reason: null,
        pickup: pricing.validatedPickup,
        created_at: new Date().toISOString()
      };
      data.bookings.unshift(bookingObj);

      // Update Payment Ledger entry
      let paymentObj = data.payments.find(p => p.razorpay_order_id === razorpay_order_id && p.status === 'created');
      if (paymentObj) {
        paymentObj.transaction_id = razorpay_payment_id;
        paymentObj.razorpay_payment_id = razorpay_payment_id;
        paymentObj.booking_id = bookingId;
        paymentObj.booking_code = bookingCode;
        paymentObj.payment_method = payment_method || 'Razorpay (UPI/Card)';
        paymentObj.gateway_reference = razorpay_payment_id;
        paymentObj.status = 'successful';
        paymentObj.updated_at = new Date().toISOString();
      } else {
        paymentObj = {
          id: `PAY-${Date.now().toString(36).toUpperCase()}`,
          transaction_id: razorpay_payment_id,
          razorpay_order_id,
          razorpay_payment_id,
          booking_id: bookingId,
          booking_code: bookingCode,
          customer_id: req.user.id,
          customer_name: bookingObj.customer_name,
          hotel_name: hotel.name,
          amount: pricing.totalAmount,
          currency: 'INR',
          payment_method: payment_method || 'Razorpay (UPI/Card)',
          gateway_reference: razorpay_payment_id,
          status: 'successful',
          created_at: new Date().toISOString()
        };
        data.payments.unshift(paymentObj);
      }

      return { booking: bookingObj, payment: paymentObj };
    });

    await persistModelUpsert(Booking, { id: result.booking.id }, result.booking);
    await persistModelUpsert(Payment, { id: result.payment.id }, result.payment);
    for (const avail of updatedAvailabilities) {
      await persistModelUpsert(RoomAvailability, { room_id: avail.room_id, date: avail.date }, avail);
    }

    notifyBookingConfirmed(result.booking);
    notifyPaymentStatus({
      userId: req.user.id,
      bookingId: result.booking.id,
      hotelId: result.booking.hotel_id,
      amount: result.payment.amount,
      success: true,
    });
    notifyOwnerNewBooking(result.booking);
    notifyOwnerPaymentUpdate({
      hotelId: result.booking.hotel_id,
      bookingId: result.booking.id,
      amount: result.payment.amount,
    });

    return res.status(200).json({
      success: true,
      message: 'Razorpay payment verified and booking confirmed successfully!',
      booking: result.booking,
      payment: result.payment
    });
  } catch (err) {
    console.error('Razorpay verification error:', err);
    return res.status(500).json({
      success: false,
      message: err.message || 'Payment verification failed.'
    });
  }
});

// ============================================================================
// 3. POST /api/payments/webhook — Razorpay Webhook Handler
// ============================================================================
router.post('/webhook', async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers['x-razorpay-signature'];

    if (!webhookSecret || !signature) {
      return res.status(400).json({ success: false, message: 'Webhook signature missing.' });
    }

    const payload = JSON.stringify(req.body);
    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(payload)
      .digest('hex');

    if (expectedSignature !== signature) {
      return res.status(400).json({ success: false, message: 'Invalid webhook signature.' });
    }

    const event = req.body.event;

    // Phase 8 Idempotent Webhook
    if (event === 'payment.captured' || event === 'payment.authorized') {
      const paymentPayload = req.body.payload.payment.entity;
      const orderId = paymentPayload.order_id;
      const paymentId = paymentPayload.id;

      let updatedWebhookPayment = null;
      db.transaction((data) => {
        let paymentRecord = data.payments.find(p => p.razorpay_order_id === orderId);
        if (paymentRecord && paymentRecord.status !== 'successful') {
           if (event === 'payment.captured') {
             // In a robust architecture, you'd confirm booking here if not already done.
             // We just mark payment record as successful if it's missing verification.
             paymentRecord.status = 'successful';
             paymentRecord.razorpay_payment_id = paymentId;
             updatedWebhookPayment = paymentRecord;
           }
        }
        return true;
      });
      if (updatedWebhookPayment) {
        await persistModelUpsert(Payment, { id: updatedWebhookPayment.id }, updatedWebhookPayment);
      }
    }

    // Acknowledge receipt
    return res.json({ status: 'ok', event_processed: event });
  } catch (err) {
    console.error('Webhook processing error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================================
// 4. GET /api/payments/admin — Platform Admin Payment Ledger
// ============================================================================
router.get('/admin', authenticate, requireRole('super_admin', 'admin', 'finance_admin'), (req, res) => {
  const payments = db.getPayments();
  return res.json({ success: true, count: payments.length, payments });
});

// ============================================================================
// 5. GET /api/payments/my — Customer Payments Ledger
// ============================================================================
router.get('/my', authenticate, (req, res) => {
  const payments = db.getPayments().filter(p => p.customer_id === req.user.id);
  return res.json({ success: true, count: payments.length, payments });
});

export default router;
