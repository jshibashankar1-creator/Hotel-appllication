import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { connectDB } from '../src/db/mongo.js';
import { db } from '../src/db/database.js';
import { User } from '../src/models/User.js';
import { Booking } from '../src/models/Booking.js';
import { RoomAvailability } from '../src/models/RoomAvailability.js';
import { JWT_SECRET } from '../src/middleware/auth.js';

describe('HotelHub Customer Session & Booking Identity Suite', () => {
  let server;
  let baseUrl;
  let customerToken;
  let customerId;
  let createdBookingId;

  before(async () => {
    await connectDB();
    await db.initPromise;
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api`;

    const suffix = Date.now();
    const reg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Session Flow Customer',
        email: `session-flow-${suffix}@example.com`,
        password: 'Password@123',
        phone: '9876599991',
      }),
    });
    assert.strictEqual(reg.status, 201);
    const data = await reg.json();
    customerToken = data.token;
    customerId = data.user.id;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      if (createdBookingId) {
        await Booking.deleteMany({ id: createdBookingId }).catch(() => {});
        await RoomAvailability.deleteMany({ date: { $in: ['2027-04-10', '2027-04-11'] } }).catch(() => {});
      }
      if (customerId) {
        await User.deleteMany({ id: customerId }).catch(() => {});
      }
      await mongoose.connection.close().catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('1. authenticate() resolves MongoDB user even when in-memory db.data.users cache misses it', async () => {
    // Simulate cold-start / unhydrated memory state by removing user from db.data.users only
    db.data.users = db.data.users.filter((u) => u.id !== customerId);

    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.strictEqual(meRes.status, 200);
    const meData = await meRes.json();
    assert.strictEqual(meData.success, true);
    assert.strictEqual(meData.user.id, customerId);
  });

  test('2. Expired and invalid tokens return 401 with explicit flags', async () => {
    const expiredToken = jwt.sign(
      { userId: customerId, role: 'customer' },
      JWT_SECRET,
      { expiresIn: -10 }
    );
    const expRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.strictEqual(expRes.status, 401);
    const expData = await expRes.json();
    assert.strictEqual(expData.isExpired, true);

    const badRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer invalid.jwt.token` },
    });
    assert.strictEqual(badRes.status, 401);
    const badData = await badRes.json();
    assert.strictEqual(badData.code, 'INVALID_TOKEN');
  });

  test('3. Booking creation preserves authenticated customer_id and never falls back to guest', async () => {
    const hotelsRes = await fetch(`${baseUrl}/hotels`);
    const hotelsData = await hotelsRes.json();
    const hotel = hotelsData.hotels[0];
    const detailRes = await fetch(`${baseUrl}/hotels/${hotel.id}`);
    const detailData = await detailRes.json();
    const room = detailData.hotel.rooms[0];

    const createRes = await fetch(`${baseUrl}/bookings/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({
        hotel_id: hotel.id,
        room_id: room.id,
        check_in_date: '2027-04-10',
        check_out_date: '2027-04-12',
        guests_count: 2,
        customer_name: 'Session Flow Customer',
        customer_email: 'session-flow@example.com',
        customer_phone: '9876599991',
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const createData = await createRes.json();
    createdBookingId = createData.booking.id;
    assert.strictEqual(createData.booking.customer_id, customerId);
  });
});
