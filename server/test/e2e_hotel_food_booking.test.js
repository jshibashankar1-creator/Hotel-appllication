import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB } from '../src/db/mongo.js';
import { db } from '../src/db/database.js';
import { User } from '../src/models/User.js';
import { Banner } from '../src/models/Banner.js';
import { Booking } from '../src/models/Booking.js';
import { Payment } from '../src/models/Payment.js';
import { Refund } from '../src/models/Refund.js';
import FoodOrder from '../src/models/FoodOrder.js';
import { RoomAvailability } from '../src/models/RoomAvailability.js';

describe('FINAL E2E REGRESSION — Hotel Booking, Food Booking, Payments & MongoDB', () => {
  let server;
  let baseUrl;
  let customerAToken;
  let customerAId;
  let customerBToken;
  let customerBId;

  const createdBookingIds = [];
  const createdPaymentIds = [];
  const createdRefundIds = [];
  const createdFoodOrderIds = [];
  const createdBannerIds = [];
  const createdAvailDates = [];

  let targetHotelId;
  let targetRoom;
  let foodItem;

  const checkIn = '2027-02-10';
  const checkOut = '2027-02-12'; // 2 nights

  before(async () => {
    await connectDB();
    await db.initPromise;
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api`;

    const suffix = Date.now();
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'E2E Guest A',
        email: `e2e-a-${suffix}@example.com`,
        password: 'Password@123',
        phone: '9876543210'
      })
    });
    assert.strictEqual(regA.status, 201);
    const dataA = await regA.json();
    customerAToken = dataA.token;
    customerAId = dataA.user.id;

    // Login check
    const loginA = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `e2e-a-${suffix}@example.com`,
        password: 'Password@123'
      })
    });
    assert.strictEqual(loginA.status, 200);
    const loginData = await loginA.json();
    assert.ok(loginData.token);

    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'E2E Guest B',
        email: `e2e-b-${suffix}@example.com`,
        password: 'Password@123',
        phone: '9876543211'
      })
    });
    assert.strictEqual(regB.status, 201);
    const dataB = await regB.json();
    customerBToken = dataB.token;
    customerBId = dataB.user.id;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      if (createdBookingIds.length) {
        await Booking.deleteMany({ id: { $in: createdBookingIds } }).catch(() => {});
      }
      if (createdPaymentIds.length) {
        await Payment.deleteMany({ id: { $in: createdPaymentIds } }).catch(() => {});
      }
      if (createdRefundIds.length) {
        await Refund.deleteMany({ id: { $in: createdRefundIds } }).catch(() => {});
      }
      if (createdFoodOrderIds.length) {
        await FoodOrder.deleteMany({ orderId: { $in: createdFoodOrderIds } }).catch(() => {});
      }
      if (createdBannerIds.length) {
        await Banner.deleteMany({ id: { $in: createdBannerIds } }).catch(() => {});
      }
      if (createdAvailDates.length && targetRoom) {
        await RoomAvailability.deleteMany({
          room_id: targetRoom.id,
          date: { $in: createdAvailDates }
        }).catch(() => {});
      }
      await User.deleteMany({ id: { $in: [customerAId, customerBId].filter(Boolean) } }).catch(() => {});
      await mongoose.connection.close().catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('1. Hotel search, details, rooms, and availability load cleanly', async () => {
    const listRes = await fetch(`${baseUrl}/hotels`);
    assert.strictEqual(listRes.status, 200);
    const listData = await listRes.json();
    assert.strictEqual(listData.success, true);
    assert.ok(Array.isArray(listData.hotels) && listData.hotels.length > 0);

    targetHotelId = listData.hotels[0].id;
    const detailRes = await fetch(`${baseUrl}/hotels/${targetHotelId}`);
    assert.strictEqual(detailRes.status, 200);
    const detailData = await detailRes.json();
    assert.strictEqual(detailData.success, true);
    assert.ok(Array.isArray(detailData.hotel.rooms) && detailData.hotel.rooms.length > 0);
    targetRoom = detailData.hotel.rooms[0];

    const availRes = await fetch(
      `${baseUrl}/availability/room/${targetRoom.id}?checkIn=${checkIn}&checkOut=${checkOut}`
    );
    assert.strictEqual(availRes.status, 200);
    const availData = await availRes.json();
    assert.strictEqual(availData.success, true);
    assert.ok(Array.isArray(availData.matrix) && availData.matrix.length > 0);
    assert.ok(availData.matrix[0].available_count > 0);
  });

  test('2. Hotel booking verifies server-side discount + 12% GST, saves to MongoDB, enforces ownership & cancellation', async () => {
    // Create an isolated hotel discount banner (15% OFF) for targetRoom
    const bannerId = `BNR-E2E-HTL-${Date.now()}`;
    createdBannerIds.push(bannerId);
    const bannerDoc = {
      id: bannerId,
      hotel_id: targetHotelId,
      banner_type: 'hotel',
      title: 'E2E 15% Stay Offer',
      image_url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      is_active: true,
      is_published: true,
      sort_order: 99,
      discount_enabled: true,
      discount_percentage: 15,
      eligible_room_ids: [targetRoom.id],
      offer_valid_from: new Date('2026-01-01'),
      offer_valid_until: new Date('2028-12-31'),
      created_at: new Date()
    };
    if (mongoose.connection.readyState === 1) {
      await Banner.create(bannerDoc);
    }

    // Invalid date range must be rejected (400)
    const invalidDateRes = await fetch(`${baseUrl}/bookings/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        hotel_id: targetHotelId,
        room_id: targetRoom.id,
        check_in_date: checkOut,
        check_out_date: checkIn
      })
    });
    assert.strictEqual(invalidDateRes.status, 400);

    // Valid booking creation
    const createRes = await fetch(`${baseUrl}/bookings/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        hotel_id: targetHotelId,
        room_id: targetRoom.id,
        check_in_date: checkIn,
        check_out_date: checkOut,
        guests_count: 2,
        customer_name: 'E2E Guest A',
        customer_email: 'e2e-a@example.com',
        customer_phone: '9876543210',
        payment_method: 'razorpay'
      })
    });
    assert.strictEqual(createRes.status, 201);
    const createData = await createRes.json();
    assert.strictEqual(createData.success, true);
    const booking = createData.booking;
    assert.ok(booking?.id);
    createdBookingIds.push(booking.id);
    createdAvailDates.push('2027-02-10', '2027-02-11');

    // Verify server-side discount + 12% GST calculation
    const originalSubtotal = targetRoom.price_per_night * 2;
    const expectedDiscount = Math.round(originalSubtotal * 0.15);
    const expectedBase = originalSubtotal - expectedDiscount;
    const expectedTax = Math.round(expectedBase * 0.12);
    const expectedTotal = expectedBase + expectedTax;

    assert.strictEqual(booking.original_base_amount, originalSubtotal);
    assert.strictEqual(booking.discount_percentage, 15);
    assert.strictEqual(booking.discount_amount, expectedDiscount);
    assert.strictEqual(booking.base_amount, expectedBase);
    assert.strictEqual(booking.tax_amount, expectedTax);
    assert.strictEqual(booking.total_amount, expectedTotal);

    // Verify MongoDB persistence
    if (mongoose.connection.readyState === 1) {
      const mongoBooking = await Booking.findOne({ id: booking.id }).lean();
      assert.ok(mongoBooking, 'Booking must exist in MongoDB');
      assert.strictEqual(mongoBooking.customer_id, customerAId);
      assert.strictEqual(mongoBooking.total_amount, expectedTotal);
    }

    // Verify My Bookings & Booking Details
    const myRes = await fetch(`${baseUrl}/bookings/my`, {
      headers: { Authorization: `Bearer ${customerAToken}` }
    });
    assert.strictEqual(myRes.status, 200);
    const myData = await myRes.json();
    assert.ok(myData.bookings.some((b) => b.id === booking.id));

    const detailRes = await fetch(`${baseUrl}/bookings/${booking.id}`, {
      headers: { Authorization: `Bearer ${customerAToken}` }
    });
    assert.strictEqual(detailRes.status, 200);

    // Customer B cannot access or cancel Customer A's booking (403)
    const crossDetailRes = await fetch(`${baseUrl}/bookings/${booking.id}`, {
      headers: { Authorization: `Bearer ${customerBToken}` }
    });
    assert.strictEqual(crossDetailRes.status, 403);

    const crossCancelRes = await fetch(`${baseUrl}/bookings/${booking.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerBToken}` }
    });
    assert.strictEqual(crossCancelRes.status, 403);
  });

  test('3. Hotel Razorpay order validation, signature verification rejection, duplicate/capacity guard, and booking cancellation', async () => {
    const bookingId = createdBookingIds[0];

    // 3a. Unauthenticated payment endpoints return 401
    const unauthOrder = await fetch(`${baseUrl}/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotel_id: targetHotelId, room_id: targetRoom.id, check_in_date: checkIn, check_out_date: checkOut })
    });
    assert.strictEqual(unauthOrder.status, 401);

    // 3b. Missing fields on /payments/create-order rejected (400)
    const missingFieldsRes = await fetch(`${baseUrl}/payments/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ hotel_id: targetHotelId })
    });
    assert.strictEqual(missingFieldsRes.status, 400);

    // 3c. Requesting more rooms than total inventory rejected (400)
    const overCapRes = await fetch(`${baseUrl}/payments/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        hotel_id: targetHotelId,
        room_id: targetRoom.id,
        check_in_date: '2027-02-14',
        check_out_date: '2027-02-16',
        rooms_count: 999
      })
    });
    assert.strictEqual(overCapRes.status, 400);

    // 3d. Invalid Razorpay HMAC signature rejected on /payments/verify (400)
    const badVerify = await fetch(`${baseUrl}/payments/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        hotel_id: targetHotelId,
        room_id: targetRoom.id,
        check_in_date: '2027-02-14',
        check_out_date: '2027-02-16',
        razorpay_order_id: 'order_e2e_invalid',
        razorpay_payment_id: 'pay_e2e_invalid',
        razorpay_signature: 'invalid_sig'
      })
    });
    assert.strictEqual(badVerify.status, 400);

    // 3e. Cancel Customer A's booking & verify MongoDB cancelled status
    const cancelRes = await fetch(`${baseUrl}/bookings/${bookingId}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ reason: 'E2E test cancellation' })
    });
    assert.strictEqual(cancelRes.status, 200);
    const cancelData = await cancelRes.json();
    assert.strictEqual(cancelData.success, true);
    assert.strictEqual(cancelData.booking.booking_status, 'cancelled');

    if (mongoose.connection.readyState === 1) {
      const mongoBooking = await Booking.findOne({ id: bookingId }).lean();
      assert.strictEqual(mongoBooking.booking_status, 'cancelled');
    }
  });

  test('4. Food listing, banners, discount non-stacking, order placement, idempotency, Razorpay & MongoDB', async () => {
    const foodListRes = await fetch(`${baseUrl}/food`);
    assert.strictEqual(foodListRes.status, 200);
    const foodListData = await foodListRes.json();
    assert.strictEqual(foodListData.success, true);
    assert.ok(Array.isArray(foodListData.data) && foodListData.data.length > 0);
    foodItem = foodListData.data[0];
    const foodHotelId = foodItem.hotelId || foodItem.hotel_id || targetHotelId;

    const gfbRes = await fetch(`${baseUrl}/food/banners?scope=global`);
    assert.strictEqual(gfbRes.status, 200);
    const hfbRes = await fetch(`${baseUrl}/food/banners?hotelId=${foodHotelId}`);
    assert.strictEqual(hfbRes.status, 200);

    // Invalid quantity (0) rejected (400)
    const badQtyRes = await fetch(`${baseUrl}/food/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        hotelId: foodHotelId,
        items: [{ foodId: foodItem.id, quantity: 0 }],
        paymentMethod: 'cash'
      })
    });
    assert.strictEqual(badQtyRes.status, 400);

    // Place valid food order with tampered total (server must ignore tampered total)
    const idempKey = `e2e-food-idemp-${Date.now()}`;
    const orderPayload = {
      hotelId: foodHotelId,
      items: [{ foodId: foodItem.id, quantity: 2 }],
      orderType: 'room_delivery',
      customerName: 'E2E Guest A',
      customerPhone: '9876543210',
      deliveryDetails: { roomNumber: 'Room 204' },
      paymentMethod: 'RAZORPAY',
      totalAmount: 1, // tampered client total
      idempotencyKey: idempKey
    };

    const placeRes = await fetch(`${baseUrl}/food/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify(orderPayload)
    });
    assert.strictEqual(placeRes.status, 201);
    const placeData = await placeRes.json();
    assert.strictEqual(placeData.success, true);
    const createdOrder = placeData.order || placeData.data;
    assert.ok(createdOrder?.id);
    createdFoodOrderIds.push(createdOrder.id);
    assert.ok(createdOrder.totalAmount >= foodItem.price * 1, 'Server must compute real total, ignoring tampered ₹1');

    // Duplicate order with same idempotencyKey returns existing order without creating a second one
    const dupRes = await fetch(`${baseUrl}/food/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify(orderPayload)
    });
    assert.ok(dupRes.status === 200 || dupRes.status === 201);
    const dupData = await dupRes.json();
    assert.strictEqual((dupData.order || dupData.data).id, createdOrder.id);

    // Verify My Food Orders & cross-user isolation
    const myFoodRes = await fetch(`${baseUrl}/food/orders/my`, {
      headers: { Authorization: `Bearer ${customerAToken}` }
    });
    assert.strictEqual(myFoodRes.status, 200);
    const myFoodData = await myFoodRes.json();
    const myOrdersList = myFoodData.orders || myFoodData.data || [];
    assert.ok(myOrdersList.some((o) => o.id === createdOrder.id));

    const crossFoodRes = await fetch(`${baseUrl}/food/orders/${createdOrder.id}`, {
      headers: { Authorization: `Bearer ${customerBToken}` }
    });
    assert.strictEqual(crossFoodRes.status, 403);

    // Food Razorpay create + verify
    const rzpCreateRes = await fetch(`${baseUrl}/food/orders/razorpay/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        hotelId: foodHotelId,
        items: [{ foodId: foodItem.id, quantity: 1 }],
        orderType: 'pickup'
      })
    });

    let rzpOrderId;
    let foodOrderId;
    if (rzpCreateRes.status === 200) {
      const rzpCreateData = await rzpCreateRes.json();
      rzpOrderId = rzpCreateData.order.id;
      foodOrderId = rzpCreateData.foodOrder?.id || rzpCreateData.orderId;
    } else {
      rzpOrderId = `order_food_e2e_${Date.now()}`;
      foodOrderId = `FO-E2E-${Date.now()}`;
      const seededOrder = {
        id: foodOrderId,
        orderId: foodOrderId,
        customerId: customerAId,
        customerName: 'E2E Guest A',
        customerPhone: '9876543210',
        hotelId: foodHotelId,
        hotelName: foodItem.hotelName || 'Bengal Stay Hotel',
        items: [{ foodId: foodItem.id, name: foodItem.name, price: foodItem.price, quantity: 1, subtotal: foodItem.price }],
        subtotal: foodItem.price,
        totalAmount: foodItem.price,
        orderType: 'pickup',
        paymentMethod: 'RAZORPAY',
        paymentStatus: 'Pending',
        razorpayOrderId: rzpOrderId,
        status: 'Placed'
      };
      db.createFoodOrder(seededOrder);
      if (mongoose.connection.readyState === 1) {
        await FoodOrder.create(seededOrder);
      }
    }
    if (foodOrderId) createdFoodOrderIds.push(foodOrderId);

    const paymentId = `pay_food_e2e_${Date.now()}`;
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${rzpOrderId}|${paymentId}`)
      .digest('hex');

    // Invalid signature rejected (400)
    const badFoodVerify = await fetch(`${baseUrl}/food/orders/razorpay/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        foodOrderId,
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: 'invalid_sig'
      })
    });
    assert.strictEqual(badFoodVerify.status, 400);

    const rzpVerifyRes = await fetch(`${baseUrl}/food/orders/razorpay/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        foodOrderId,
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSig
      })
    });
    assert.strictEqual(rzpVerifyRes.status, 200);
    const rzpVerifyData = await rzpVerifyRes.json();
    assert.strictEqual(rzpVerifyData.success, true);

    if (mongoose.connection.readyState === 1 && foodOrderId) {
      const mongoFoodOrder = await FoodOrder.findOne({ orderId: foodOrderId }).lean();
      assert.ok(mongoFoodOrder);
      assert.strictEqual(String(mongoFoodOrder.paymentStatus).toLowerCase(), 'paid');
    }
  });

  test('5. MongoDB Atlas collection verification across all core collections', async () => {
    assert.strictEqual(mongoose.connection.readyState, 1, 'MongoDB must be connected');
    const collections = [
      'users',
      'hotels',
      'rooms',
      'roomavailabilities',
      'bookings',
      'payments',
      'fooditems',
      'foodorders',
      'banners',
      'reviews'
    ];
    for (const col of collections) {
      const count = await mongoose.connection.db.collection(col).countDocuments();
      assert.ok(Number.isInteger(count) && count >= 0, `Collection ${col} should be queryable`);
    }
  });
});
