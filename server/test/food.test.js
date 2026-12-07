import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

import app from '../src/app.js';
import { db } from '../src/db/database.js';
import { ensureFiveFoodItemsPerHotel } from '../src/db/seed-food.js';
import { JWT_SECRET } from '../src/middleware/auth.js';

let server;
let baseUrl;
let owner1Token;
let owner2Token;
let superAdminToken;
let hotelAdminToken;
let customerToken;
let otherCustomerToken;
const createdTestIds = [];
const createdOrderIds = [];
const createdBookingIds = [];
const createdUserIds = [];
const createdFoodBannerIds = [];

before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}/api`;
      resolve();
    });
  });

  owner1Token = jwt.sign({ userId: 'USR-OWNER-1' }, JWT_SECRET, { expiresIn: '1h' });
  owner2Token = jwt.sign({ userId: 'USR-OWNER-2' }, JWT_SECRET, { expiresIn: '1h' });
  superAdminToken = jwt.sign({ userId: 'USR-SUPER-ADMIN' }, JWT_SECRET, { expiresIn: '1h' });
  const hotelAdmin = db.getUsers().find((user) => user.role === 'hotel_admin');
  assert.ok(hotelAdmin, 'A seeded hotel_admin user is required for authorization tests');
  hotelAdminToken = jwt.sign({ userId: hotelAdmin.id }, JWT_SECRET, { expiresIn: '1h' });
  const cust = db.getUsers().find((u) => u.role === 'customer') || { id: 'USR-CUST-1' };
  customerToken = jwt.sign({ userId: cust.id }, JWT_SECRET, { expiresIn: '1h' });

  // Create a dedicated test customer with no default bookings for clean isolation
  const testCustId = `USR-TEST-FOOD-${Date.now()}`;
  createdUserIds.push(testCustId);
  db.transaction((data) => {
    data.users.push({
      id: testCustId,
      name: 'Test Food Customer',
      email: `${testCustId.toLowerCase()}@test.local`,
      password: 'hashed',
      role: 'customer',
      status: 'active',
      phone: '9998887776',
    });
  });
  otherCustomerToken = jwt.sign({ userId: testCustId }, JWT_SECRET, { expiresIn: '1h' });
});

after(async () => {
  for (const id of createdTestIds) {
    db.deleteFoodItem(id);
  }
  db.transaction((data) => {
    if (createdOrderIds.length > 0 && Array.isArray(data.food_orders)) {
      data.food_orders = data.food_orders.filter((o) => !createdOrderIds.includes(o.orderId));
    }
    if (createdBookingIds.length > 0 && Array.isArray(data.bookings)) {
      data.bookings = data.bookings.filter((b) => !createdBookingIds.includes(b.id));
    }
    if (createdUserIds.length > 0 && Array.isArray(data.users)) {
      data.users = data.users.filter((u) => !createdUserIds.includes(u.id));
    }
    if (createdFoodBannerIds.length > 0 && Array.isArray(data.food_banners)) {
      data.food_banners = data.food_banners.filter((b) => !createdFoodBannerIds.includes(b.id));
    }
    const h1 = (data.hotels || []).find((h) => h.id === 'HTL-001');
    if (h1) h1.room_billing_enabled = true;
  });
  await new Promise((resolve) => {
    if (server) server.close(resolve);
    else resolve();
  });
});

describe('HotelHub Food API Test Suite', () => {
  test('1. GET /api/food returns available food items from multiple hotels', async () => {
    const res = await fetch(`${baseUrl}/food`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 4, 'Expected seeded food items');

    const hotelIds = new Set(body.data.map((item) => item.hotel_id || item.hotel?.id));
    assert.ok(hotelIds.size >= 2, 'Expected food items from multiple hotels');

    const sample = body.data[0];
    assert.ok(sample.name, 'Food item should have name');
    assert.ok(sample.price > 0, 'Food item should have price');
    assert.ok(sample.hotel && sample.hotel.name, 'Food item should include hotel details');
  });

  test('2. GET /api/food?category=Biryani filters by category', async () => {
    const res = await fetch(`${baseUrl}/food?category=Biryani`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(body.data.length >= 1);
    for (const item of body.data) {
      assert.strictEqual(item.category.toLowerCase(), 'biryani');
    }
  });

  test('3. GET /api/food?search=Sea+Hawk filters by hotel name', async () => {
    const res = await fetch(`${baseUrl}/food?search=Sea%20Hawk`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(body.data.length >= 1);
    for (const item of body.data) {
      assert.ok(
        (item.hotelName || item.hotel?.name || '').toLowerCase().includes('sea hawk'),
        'Expected matched hotel name'
      );
    }
  });

  test('4. GET /api/food?search=Bengali filters by cuisine', async () => {
    const res = await fetch(`${baseUrl}/food?search=Bengali`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(body.data.length >= 1);
  });

  test('5. GET /api/food/hotel/HTL-001 returns food for specific hotel', async () => {
    const res = await fetch(`${baseUrl}/food/hotel/HTL-001`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(body.data.length >= 1);
    for (const item of body.data) {
      assert.strictEqual(item.hotel_id, 'HTL-001');
    }
  });

  test('6. GET /api/food/hotel/HTL-002 returns only HTL-002 food items', async () => {
    const res = await fetch(`${baseUrl}/food/hotel/HTL-002`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(body.data.length >= 1);
    for (const item of body.data) {
      assert.strictEqual(item.hotel_id, 'HTL-002');
    }
  });

  test('7. Hotel Admin can create, update, and delete food for own hotel, and is blocked from other hotels', async () => {
    // Attempt to create for another hotel (HTL-002) -> 403
    const forbiddenRes = await fetch(`${baseUrl}/food/admin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        hotel_id: 'HTL-002',
        name: 'Unauthorized Dish',
        category: 'Lunch',
        price: 199,
      }),
    });
    assert.strictEqual(forbiddenRes.status, 403);

    // Create for own hotel (HTL-001) -> 201
    const createRes = await fetch(`${baseUrl}/food/admin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        hotel_id: 'HTL-001',
        name: 'Admin Special Prawn Curry',
        category: 'Lunch',
        price: 390,
        description: 'Fresh coastal prawns in coconut mustard gravy',
        isVegetarian: false,
        isAvailable: true,
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const created = await createRes.json();
    assert.strictEqual(created.success, true);
    const newId = created.data.id;
    createdTestIds.push(newId);

    // Verify it appears in HTL-001 menu and not in HTL-002 menu
    const htl1Res = await fetch(`${baseUrl}/food/hotel/HTL-001`);
    const htl1Body = await htl1Res.json();
    assert.ok(htl1Body.data.some((f) => f.id === newId), 'Created item should appear in HTL-001 menu');

    const htl2Res = await fetch(`${baseUrl}/food/hotel/HTL-002`);
    const htl2Body = await htl2Res.json();
    assert.ok(!htl2Body.data.some((f) => f.id === newId), 'Created item must not appear in HTL-002 menu');

    // Mark unavailable (sold out) and verify includeUnavailable=true returns it
    const updateRes = await fetch(`${baseUrl}/food/admin/${newId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ isAvailable: false }),
    });
    assert.strictEqual(updateRes.status, 200);

    const soldOutRes = await fetch(`${baseUrl}/food/hotel/HTL-001?includeUnavailable=true`);
    const soldOutBody = await soldOutRes.json();
    const foundSoldOut = soldOutBody.data.find((f) => f.id === newId);
    assert.ok(foundSoldOut, 'Sold-out item should appear when includeUnavailable=true');
    assert.strictEqual(foundSoldOut.isAvailable, false);

    // Delete item
    const delRes = await fetch(`${baseUrl}/food/admin/${newId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.strictEqual(delRes.status, 200);
  });

  test('8. Every hotel has 5 food items, each hotel menu is isolated, and seeding is idempotent', async () => {
    const hotels = db.getHotels();
    assert.ok(hotels.length >= 1, 'Expected at least 1 hotel in database');

    const allRes = await fetch(`${baseUrl}/food`);
    assert.strictEqual(allRes.status, 200);
    const allBody = await allRes.json();
    assert.ok(allBody.data.length >= hotels.length * 5, 'Expected Home Food API to return food from all hotels');

    for (const h of hotels) {
      const res = await fetch(`${baseUrl}/food/hotel/${h.id}`);
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.length, 5, `Expected 5 food items for hotel ${h.id}`);
      for (const item of body.data) {
        assert.strictEqual(item.hotel_id, h.id, `Expected item ${item.id} to belong to ${h.id}`);
      }
    }

    // Run seed twice and confirm 0 duplicates added
    const r1 = ensureFiveFoodItemsPerHotel(5);
    const r2 = ensureFiveFoodItemsPerHotel(5);
    for (const entry of [...r1, ...r2]) {
      assert.strictEqual(entry.addedCount, 0, `Expected 0 duplicates added for ${entry.hotelId}`);
      assert.strictEqual(entry.finalCount, 5, `Expected 5 items for ${entry.hotelId}`);
    }
  });

  test('9. Customer can place a food order with backend price validation, idempotency, and Hotel Admin can update status', async () => {
    const htl1Menu = db.getFoodItemsByHotel('HTL-001').filter((f) => f.isAvailable !== false);
    assert.ok(htl1Menu.length >= 2, 'Expected at least 2 available items in HTL-001');
    const itemA = htl1Menu[0];
    const itemB = htl1Menu[1];
    const expectedTotal = Number(itemA.price) * 2 + Number(itemB.price) * 1;
    const idemKey = `TEST-IDEM-${Date.now()}`;

    // Place order (with tampered client totalAmount=1 to verify backend ignores it)
    const placeRes = await fetch(`${baseUrl}/food/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({
        hotelId: 'HTL-001',
        customerName: 'Test Guest',
        customerPhone: '9876543210',
        orderType: 'room_delivery',
        deliveryDetails: { roomNumber: '302', notes: 'Extra spicy' },
        totalAmount: 1,
        idempotencyKey: idemKey,
        items: [
          { foodId: itemA.id, quantity: 2, price: 1 },
          { foodId: itemB.id, quantity: 1, price: 1 },
        ],
      }),
    });
    assert.strictEqual(placeRes.status, 201);
    const placeBody = await placeRes.json();
    assert.strictEqual(placeBody.success, true);
    assert.ok(placeBody.order.orderId.startsWith('FD-'));
    assert.strictEqual(placeBody.order.totalAmount, expectedTotal, 'Backend must compute authoritative total');
    assert.strictEqual(placeBody.order.orderStatus, 'Pending');
    createdOrderIds.push(placeBody.order.orderId);

    // Duplicate double-tap with same idempotencyKey returns existing order without creating a second one
    const dupRes = await fetch(`${baseUrl}/food/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({
        hotelId: 'HTL-001',
        customerName: 'Test Guest',
        customerPhone: '9876543210',
        orderType: 'room_delivery',
        idempotencyKey: idemKey,
        items: [{ foodId: itemA.id, quantity: 2 }],
      }),
    });
    assert.strictEqual(dupRes.status, 200);
    const dupBody = await dupRes.json();
    assert.strictEqual(dupBody.order.orderId, placeBody.order.orderId);

    // Customer My Food Orders includes the order
    const myRes = await fetch(`${baseUrl}/food/orders/my`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.strictEqual(myRes.status, 200);
    const myBody = await myRes.json();
    assert.ok(myBody.orders.some((o) => o.orderId === placeBody.order.orderId));

    // Hotel Admin for HTL-001 sees the order
    const adminOrdersRes = await fetch(`${baseUrl}/food/admin/orders`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.strictEqual(adminOrdersRes.status, 200);
    const adminOrdersBody = await adminOrdersRes.json();
    assert.ok(adminOrdersBody.orders.some((o) => o.orderId === placeBody.order.orderId));

    // Another hotel's admin (owner2 -> HTL-002) is blocked (403) from updating HTL-001's order
    const forbiddenStatusRes = await fetch(`${baseUrl}/food/admin/orders/${placeBody.order.orderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner2Token}`,
      },
      body: JSON.stringify({ orderStatus: 'Accepted' }),
    });
    assert.strictEqual(forbiddenStatusRes.status, 403);

    // HTL-001 admin updates status -> Preparing
    const statusRes = await fetch(`${baseUrl}/food/admin/orders/${placeBody.order.orderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ orderStatus: 'Preparing' }),
    });
    assert.strictEqual(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.strictEqual(statusBody.order.orderStatus, 'Preparing');
  });
});

describe('Food Payment & Room Bill Eligibility Suite (12 Cases)', () => {
  function seedTestBooking({ customerId, hotelId, status = 'confirmed', roomId = 'RM-TEST-1', roomBillEnabled = true }) {
    const id = `BKG-TEST-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    createdBookingIds.push(id);
    const hotel = db.getHotelById(hotelId);
    db.transaction((data) => {
      data.bookings.push({
        id,
        booking_code: `HTL-${Math.floor(10000 + Math.random() * 89999)}`,
        hotel_id: hotelId,
        hotel_name: hotel?.name || hotelId,
        room_id: roomId,
        room_name: 'Room 204',
        customer_id: customerId,
        customer_name: 'Test Food Customer',
        customer_email: 'test@test.local',
        customer_phone: '9998887776',
        check_in_date: '2026-12-05',
        check_out_date: '2026-12-08',
        nights: 3,
        guests_count: 2,
        base_amount: 6000,
        tax_amount: 720,
        total_amount: 6720,
        commission_rate: 15,
        commission_amount: 1008,
        owner_payout: 5712,
        payment_status: 'paid',
        booking_status: status,
        room_bill_enabled: roomBillEnabled,
      });
    });
    return id;
  }

  test('1-8 & 10. Same-hotel Room Bill allowed, mismatches/cancelled/checked-out/disabled rejected, no duplicate room bill entries', async () => {
    const testCustId = createdUserIds[0];
    const htl1Food = db.getFoodItemsByHotel('HTL-001').find((f) => f.isAvailable !== false);
    const htl2Food = db.getFoodItemsByHotel('HTL-002').find((f) => f.isAvailable !== false);
    assert.ok(htl1Food && htl2Food);

    // Case 3: No active booking -> Razorpay only
    const noStayOpt = await fetch(`${baseUrl}/food/orders/payment-options?hotelId=HTL-001`, {
      headers: { Authorization: `Bearer ${otherCustomerToken}` },
    });
    const noStayJson = await noStayOpt.json();
    assert.strictEqual(noStayJson.roomBillEligible, false);
    assert.deepStrictEqual(noStayJson.paymentMethods, ['RAZORPAY']);

    // Case 4: Cancelled booking -> Razorpay only
    const cancelledId = seedTestBooking({ customerId: testCustId, hotelId: 'HTL-001', status: 'cancelled' });
    const cancOpt = await (await fetch(`${baseUrl}/food/orders/payment-options?hotelId=HTL-001`, {
      headers: { Authorization: `Bearer ${otherCustomerToken}` },
    })).json();
    assert.strictEqual(cancOpt.roomBillEligible, false);

    // Case 5: Checked-out booking -> Razorpay only
    seedTestBooking({ customerId: testCustId, hotelId: 'HTL-001', status: 'checked_out' });
    const coOpt = await (await fetch(`${baseUrl}/food/orders/payment-options?hotelId=HTL-001`, {
      headers: { Authorization: `Bearer ${otherCustomerToken}` },
    })).json();
    assert.strictEqual(coOpt.roomBillEligible, false);

    // Case 1: Active confirmed booking at HTL-001 -> Room Bill allowed for HTL-001
    const activeBookingId = seedTestBooking({ customerId: testCustId, hotelId: 'HTL-001', status: 'confirmed' });
    const sameHotelOpt = await (await fetch(`${baseUrl}/food/orders/payment-options?hotelId=HTL-001`, {
      headers: { Authorization: `Bearer ${otherCustomerToken}` },
    })).json();
    assert.strictEqual(sameHotelOpt.roomBillEligible, true);
    assert.deepStrictEqual(sameHotelOpt.paymentMethods, ['RAZORPAY', 'ROOM_BILL']);

    // Case 2 & 8: Active stay at HTL-001, food from HTL-002 -> Razorpay only & Room Bill rejected (403)
    const diffHotelOpt = await (await fetch(`${baseUrl}/food/orders/payment-options?hotelId=HTL-002`, {
      headers: { Authorization: `Bearer ${otherCustomerToken}` },
    })).json();
    assert.strictEqual(diffHotelOpt.roomBillEligible, false);
    assert.deepStrictEqual(diffHotelOpt.paymentMethods, ['RAZORPAY']);

    const diffHotelBillRes = await fetch(`${baseUrl}/food/orders/room-bill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherCustomerToken}` },
      body: JSON.stringify({
        hotelId: 'HTL-002',
        customerName: 'Test Food Customer',
        customerPhone: '9998887776',
        items: [{ foodId: htl2Food.id, quantity: 1 }],
      }),
    });
    assert.strictEqual(diffHotelBillRes.status, 403);

    // Case 6: Hotel disables room billing -> Razorpay only & Room Bill rejected (403)
    await fetch(`${baseUrl}/food/admin/room-billing`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ room_billing_enabled: false }),
    });
    const disabledOpt = await (await fetch(`${baseUrl}/food/orders/payment-options?hotelId=HTL-001`, {
      headers: { Authorization: `Bearer ${otherCustomerToken}` },
    })).json();
    assert.strictEqual(disabledOpt.roomBillEligible, false);
    // Re-enable room billing
    await fetch(`${baseUrl}/food/admin/room-billing`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ room_billing_enabled: true }),
    });

    // Case 7: Customer cannot use another customer's booking (customerToken has no booking at HTL-001 if none seeded for them, or test direct check)
    const otherCustAttempt = await fetch(`${baseUrl}/food/orders/room-bill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        hotelId: 'HTL-001',
        bookingId: activeBookingId,
        customerName: 'Other Customer',
        customerPhone: '9998887776',
        items: [{ foodId: htl1Food.id, quantity: 1 }],
      }),
    });
    // customerToken only succeeds if customerToken owns its own active HTL-001 booking; never linked to activeBookingId
    if (otherCustAttempt.status === 201) {
      const b = await otherCustAttempt.json();
      createdOrderIds.push(b.order.orderId);
      assert.notStrictEqual(b.order.bookingId, activeBookingId, 'Must never bill to another customer booking');
    }

    // Case 9 & 10: Place Room Bill order (client sends tampered price=1) & duplicate idempotencyKey
    const idem = `RB-IDEM-${Date.now()}`;
    const rbPayload = {
      hotelId: 'HTL-001',
      customerName: 'Test Food Customer',
      customerPhone: '9998887776',
      orderType: 'room_delivery',
      idempotencyKey: idem,
      totalAmount: 1,
      items: [{ foodId: htl1Food.id, quantity: 2, price: 1 }],
    };
    const rbRes1 = await fetch(`${baseUrl}/food/orders/room-bill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherCustomerToken}` },
      body: JSON.stringify(rbPayload),
    });
    assert.strictEqual(rbRes1.status, 201);
    const rbJson1 = await rbRes1.json();
    createdOrderIds.push(rbJson1.order.orderId);
    assert.strictEqual(rbJson1.order.paymentMethod, 'ROOM_BILL');
    assert.strictEqual(rbJson1.order.paymentStatus, 'AddedToRoomBill');
    assert.strictEqual(rbJson1.order.totalAmount, Number(htl1Food.price) * 2);
    assert.strictEqual(rbJson1.order.bookingId, activeBookingId);

    // Duplicate call
    const rbRes2 = await fetch(`${baseUrl}/food/orders/room-bill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherCustomerToken}` },
      body: JSON.stringify(rbPayload),
    });
    assert.strictEqual(rbRes2.status, 200);
    const rbJson2 = await rbRes2.json();
    assert.strictEqual(rbJson2.duplicate, true);
    assert.strictEqual(rbJson2.order.orderId, rbJson1.order.orderId);

    const updatedBooking = db.getBookingById(activeBookingId);
    assert.strictEqual(updatedBooking.room_bill_charges.length, 1, 'No duplicate room bill entries');
    assert.strictEqual(updatedBooking.room_bill_total, Number(htl1Food.price) * 2);

    // Case 12: Hotel admin for HTL-002 cannot see HTL-001 orders
    const owner2Orders = await (await fetch(`${baseUrl}/food/admin/orders`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    })).json();
    assert.ok(!owner2Orders.orders.some((o) => o.orderId === rbJson1.order.orderId));
  });

  test('11. Razorpay payment verification success and failure', async () => {
    const prevSecret = process.env.RAZORPAY_KEY_SECRET;
    process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_12345';
    try {
      const htl1Food = db.getFoodItemsByHotel('HTL-001').find((f) => f.isAvailable !== false);
      const rzpOrderId = `order_test_${Date.now()}`;
      const foodOrderId = `FD-RZP-${Date.now()}`;
      createdOrderIds.push(foodOrderId);

      db.createFoodOrder({
        orderId: foodOrderId,
        customerId: createdUserIds[0],
        customerName: 'Test Food Customer',
        customerPhone: '9998887776',
        hotelId: 'HTL-001',
        hotelName: 'Hotel Sea Hawk New Digha',
        items: [{ foodId: htl1Food.id, name: htl1Food.name, price: htl1Food.price, quantity: 1, subtotal: htl1Food.price }],
        subtotal: htl1Food.price,
        taxes: 0,
        totalAmount: htl1Food.price,
        orderStatus: 'Pending',
        orderType: 'pickup',
        paymentMethod: 'RAZORPAY',
        paymentStatus: 'Pending',
        razorpayOrderId: rzpOrderId,
      });

      // Invalid signature -> 400 & Failed
      const badRes = await fetch(`${baseUrl}/food/orders/razorpay/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherCustomerToken}` },
        body: JSON.stringify({
          foodOrderId,
          razorpay_order_id: rzpOrderId,
          razorpay_payment_id: 'pay_test_123',
          razorpay_signature: 'invalid_signature',
        }),
      });
      assert.strictEqual(badRes.status, 400);
      assert.strictEqual(db.getFoodOrderById(foodOrderId).paymentStatus, 'Failed');

      // Valid HMAC-SHA256 signature -> 200 & Paid
      const payId = 'pay_test_valid_456';
      const validSig = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(`${rzpOrderId}|${payId}`)
        .digest('hex');

      const goodRes = await fetch(`${baseUrl}/food/orders/razorpay/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherCustomerToken}` },
        body: JSON.stringify({
          foodOrderId,
          razorpay_order_id: rzpOrderId,
          razorpay_payment_id: payId,
          razorpay_signature: validSig,
        }),
      });
      assert.strictEqual(goodRes.status, 200);
      const goodJson = await goodRes.json();
      assert.strictEqual(goodJson.order.paymentStatus, 'Paid');
      assert.strictEqual(goodJson.order.razorpayPaymentId, payId);
    } finally {
      if (prevSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET = prevSecret;
    }
  });
});

describe('Hotel Admin Food Banner Suite', () => {
  test('Admin CRUD, disable/enable, delete, and strict per-hotel isolation', async () => {
    const publicList = await fetch(`${baseUrl}/food/admin/banners`);
    assert.strictEqual(publicList.status, 401, 'Admin listing requires authentication');

    const unauthenticatedCreate = await fetch(`${baseUrl}/food/admin/banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotelId: 'HTL-001', image: 'https://example.com/banner.jpg' }),
    });
    assert.strictEqual(unauthenticatedCreate.status, 401, 'Admin creation requires authentication');

    const crossHotelCreate = await fetch(`${baseUrl}/food/admin/banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ hotelId: 'HTL-002', image: 'https://example.com/banner.jpg' }),
    });
    assert.strictEqual(crossHotelCreate.status, 403, 'Admin creation checks hotel ownership');

    // 1. Create two banners for HTL-001
    const b1Res = await fetch(`${baseUrl}/food/admin/banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        hotelId: 'HTL-001',
        title: 'Royal Biryani Special',
        subtitle: 'Served hot with raita',
        offerText: '10% OFF',
        ctaLabel: 'Order Now',
        displayOrder: 2,
        isActive: true,
        image: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
      }),
    });
    assert.strictEqual(b1Res.status, 201);
    const b1 = (await b1Res.json()).banner;
    createdFoodBannerIds.push(b1.id);

    const b2Res = await fetch(`${baseUrl}/food/admin/banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        hotelId: 'HTL-001',
        title: 'Chef Seafood Platter',
        subtitle: 'Fresh coastal catch',
        offerText: 'FREE DESSERT',
        ctaLabel: 'Try Now',
        displayOrder: 1,
        isActive: true,
        image: 'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=800&q=80',
      }),
    });
    assert.strictEqual(b2Res.status, 201);
    const b2 = (await b2Res.json()).banner;
    createdFoodBannerIds.push(b2.id);

    const draftRes = await fetch(`${baseUrl}/food/admin/banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        hotelId: 'HTL-001',
        title: 'Unpublished Draft',
        image: 'https://example.com/draft.jpg',
        isPublished: false,
      }),
    });
    assert.strictEqual(draftRes.status, 201);
    const draft = (await draftRes.json()).banner;
    createdFoodBannerIds.push(draft.id);

    const otherHotelBannerRes = await fetch(`${baseUrl}/food/admin/banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner2Token}` },
      body: JSON.stringify({
        hotelId: 'HTL-002',
        title: 'Other Hotel Banner',
        image: 'https://example.com/other-hotel.jpg',
      }),
    });
    assert.strictEqual(otherHotelBannerRes.status, 201);
    const otherHotelBanner = (await otherHotelBannerRes.json()).banner;
    createdFoodBannerIds.push(otherHotelBanner.id);

    // 2. Public endpoint returns HTL-001 banners sorted by displayOrder (b2 then b1)
    const pub1Res = await fetch(`${baseUrl}/food/banners?hotelId=HTL-001`);
    assert.strictEqual(pub1Res.status, 200, 'Public banner GET works without an authentication token');
    const pub1 = await pub1Res.json();
    assert.strictEqual(pub1.success, true);
    const ids1 = pub1.banners.map((b) => b.id);
    assert.ok(ids1.indexOf(b2.id) !== -1 && ids1.indexOf(b1.id) !== -1);
    assert.ok(ids1.indexOf(b2.id) < ids1.indexOf(b1.id), 'Expected displayOrder sorting');
    assert.ok(!ids1.includes(draft.id), 'Unpublished banners must not appear publicly');
    assert.ok(!ids1.includes(otherHotelBanner.id), 'Banners from other hotels must not appear');

    // 3. HTL-002 does NOT see HTL-001 banners
    const pub2Res = await fetch(`${baseUrl}/food/banners?hotelId=HTL-002`);
    const pub2 = await pub2Res.json();
    assert.ok(pub2.banners.some((b) => b.id === otherHotelBanner.id));
    assert.ok(!pub2.banners.some((b) => b.id === b1.id || b.id === b2.id));

    const unauthenticatedEdit = await fetch(`${baseUrl}/food/admin/banners/${b1.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unauthenticated edit' }),
    });
    assert.strictEqual(unauthenticatedEdit.status, 401, 'Admin editing requires authentication');

    const unauthenticatedDelete = await fetch(`${baseUrl}/food/admin/banners/${b1.id}`, {
      method: 'DELETE',
    });
    assert.strictEqual(unauthenticatedDelete.status, 401, 'Admin deletion requires authentication');

    // 4. Cross-hotel admin (owner2) blocked (403)
    const crossEdit = await fetch(`${baseUrl}/food/admin/banners/${b1.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner2Token}` },
      body: JSON.stringify({ title: 'Hacked' }),
    });
    assert.strictEqual(crossEdit.status, 403);
    const crossDelete = await fetch(`${baseUrl}/food/admin/banners/${b1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.strictEqual(crossDelete.status, 403, 'Admin deletion checks hotel ownership');

    // 5. Edit & disable b1
    const editRes = await fetch(`${baseUrl}/food/admin/banners/${b1.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ title: 'Updated Biryani Banner', isActive: false }),
    });
    assert.strictEqual(editRes.status, 200);
    assert.strictEqual((await editRes.json()).banner.title, 'Updated Biryani Banner');

    // Disabled banner disappears from public API
    const pubAfterDisable = await (await fetch(`${baseUrl}/food/banners?hotelId=HTL-001`)).json();
    assert.ok(!pubAfterDisable.banners.some((b) => b.id === b1.id));

    // Still visible in admin list
    const adminList = await (await fetch(`${baseUrl}/food/admin/banners`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    })).json();
    assert.ok(adminList.banners.some((b) => b.id === b1.id && b.isActive === false));
    const otherAdminList = await (await fetch(`${baseUrl}/food/admin/banners`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    })).json();
    assert.ok(!otherAdminList.banners.some((b) => b.id === b1.id));

    // 6. Delete b1 & b2
    const del1 = await fetch(`${baseUrl}/food/admin/banners/${b1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.strictEqual(del1.status, 200);
    const del2 = await fetch(`${baseUrl}/food/admin/banners/${b2.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.strictEqual(del2.status, 200);

    const pubAfterDel = await (await fetch(`${baseUrl}/food/banners?hotelId=HTL-001`)).json();
    assert.ok(!pubAfterDel.banners.some((b) => b.id === b1.id || b.id === b2.id));

    const deleteOtherHotelBanner = await fetch(`${baseUrl}/food/admin/banners/${otherHotelBanner.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.strictEqual(deleteOtherHotelBanner.status, 200);
  });

  test('Global Food Section Banners: Super Admin CRUD, hotel-admin 403, and separation from hotel banners', async () => {
    const g1Res = await fetch(`${baseUrl}/food/admin/global-banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superAdminToken}` },
      body: JSON.stringify({
        title: 'All Hotels Food Fest',
        subtitle: 'Fresh coastal dishes across Digha',
        offerText: '20% OFF',
        ctaLabel: 'Order Now',
        displayOrder: 2,
        isActive: true,
        image: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
      }),
    });
    assert.strictEqual(g1Res.status, 201);
    const g1 = (await g1Res.json()).banner;
    createdFoodBannerIds.push(g1.id);
    assert.strictEqual(g1.scope, 'global');
    assert.strictEqual(g1.hotelId, null);

    const globalListRes = await fetch(`${baseUrl}/food/admin/global-banners`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    assert.strictEqual(globalListRes.status, 200);
    assert.ok((await globalListRes.json()).banners.some((banner) => banner.id === g1.id));

    const g2Res = await fetch(`${baseUrl}/food/admin/global-banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superAdminToken}` },
      body: JSON.stringify({
        title: 'Weekend Biryani Bonanza',
        subtitle: 'Top rated across partner kitchens',
        displayOrder: 1,
        isActive: true,
        image: 'https://images.unsplash.com/photo-1633945274405-b6c8069047b0?auto=format&fit=crop&w=800&q=80',
      }),
    });
    assert.strictEqual(g2Res.status, 201);
    const g2 = (await g2Res.json()).banner;
    createdFoodBannerIds.push(g2.id);

    for (const token of [hotelAdminToken, owner1Token]) {
      for (const { method, bannerId } of [
        { method: 'GET' },
        { method: 'POST' },
        { method: 'PUT', bannerId: g1.id },
        { method: 'DELETE', bannerId: g2.id },
      ]) {
        const path = bannerId
          ? `/food/admin/global-banners/${bannerId}`
          : '/food/admin/global-banners';
        const response = await fetch(`${baseUrl}${path}`, {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          ...(method === 'POST' ? {
            body: JSON.stringify({
              title: 'Unauthorized Global',
              image: 'https://example.com/unauthorized-global.jpg',
            }),
          } : {}),
        });
        assert.strictEqual(response.status, 403, `${method} ${path} must reject hotel roles`);
      }
    }

    const pubGlobal = await (await fetch(`${baseUrl}/food/banners?scope=global`)).json();
    assert.strictEqual(pubGlobal.success, true);
    const gIds = pubGlobal.banners.map((b) => b.id);
    assert.ok(gIds.indexOf(g2.id) !== -1 && gIds.indexOf(g1.id) !== -1);
    assert.ok(gIds.indexOf(g2.id) < gIds.indexOf(g1.id));

    const pubHtl1 = await (await fetch(`${baseUrl}/food/banners?hotelId=HTL-001`)).json();
    assert.ok(!pubHtl1.banners.some((b) => b.id === g1.id || b.id === g2.id));

    const disRes = await fetch(`${baseUrl}/food/admin/global-banners/${g1.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superAdminToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.strictEqual(disRes.status, 200);
    const pubAfterDis = await (await fetch(`${baseUrl}/food/banners?scope=global`)).json();
    assert.ok(!pubAfterDis.banners.some((b) => b.id === g1.id));

    const hotelBannerRes = await fetch(`${baseUrl}/food/admin/banners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        hotelId: 'HTL-001',
        title: 'Hotel-only food banner',
        image: 'https://example.com/hotel-food-banner.jpg',
      }),
    });
    assert.strictEqual(hotelBannerRes.status, 201);
    const hotelBanner = (await hotelBannerRes.json()).banner;
    createdFoodBannerIds.push(hotelBanner.id);

    const superAdminHotelBannerRequests = [
      { method: 'GET', path: '/food/admin/banners' },
      {
        method: 'POST',
        path: '/food/admin/banners',
        body: { hotelId: 'HTL-001', image: 'https://example.com/unauthorized-hotel-banner.jpg' },
      },
      { method: 'PUT', path: `/food/admin/banners/${hotelBanner.id}`, body: { title: 'Unauthorized edit' } },
      { method: 'DELETE', path: `/food/admin/banners/${hotelBanner.id}` },
    ];
    for (const { method, path, body } of superAdminHotelBannerRequests) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superAdminToken}`,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      assert.strictEqual(response.status, 403, `Super Admin must not access ${method} ${path}`);
    }
    const hotelBannerCleanup = await fetch(`${baseUrl}/food/admin/banners/${hotelBanner.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.strictEqual(hotelBannerCleanup.status, 200);
    createdFoodBannerIds.pop();

    assert.strictEqual((await fetch(`${baseUrl}/food/admin/global-banners/${g1.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${superAdminToken}` } })).status, 200);
    assert.strictEqual((await fetch(`${baseUrl}/food/admin/global-banners/${g2.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${superAdminToken}` } })).status, 200);
  });
});
