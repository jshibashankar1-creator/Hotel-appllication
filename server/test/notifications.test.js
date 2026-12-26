import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB } from '../src/db/mongo.js';
import { db } from '../src/db/database.js';
import { User } from '../src/models/User.js';
import { Notification } from '../src/models/Notification.js';
import { DeviceToken } from '../src/models/DeviceToken.js';
import { getFirebaseStatus, resetFirebaseForTests } from '../src/config/firebase.js';
import { sendNotificationToUser } from '../src/services/notification.service.js';

describe('HotelHub FCM Push & Notification Center Suite', () => {
  let server;
  let baseUrl;
  let customerAToken;
  let customerAId;
  let customerBToken;
  let customerBId;
  let testFcmToken;
  let createdNotificationId;

  before(async () => {
    await connectDB();
    await db.initPromise;
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api`;

    const suffix = Date.now();
    testFcmToken = `fcm_test_token_${suffix}`;

    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Notif Tester A',
        email: `notif-a-${suffix}@example.com`,
        password: 'Password@123',
        phone: '9876533331',
      }),
    });
    assert.strictEqual(regA.status, 201);
    const dataA = await regA.json();
    customerAToken = dataA.token;
    customerAId = dataA.user.id;

    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Notif Tester B',
        email: `notif-b-${suffix}@example.com`,
        password: 'Password@123',
        phone: '9876533332',
      }),
    });
    assert.strictEqual(regB.status, 201);
    const dataB = await regB.json();
    customerBToken = dataB.token;
    customerBId = dataB.user.id;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await Notification.deleteMany({ user_id: { $in: [customerAId, customerBId].filter(Boolean) } }).catch(() => {});
      await DeviceToken.deleteMany({ token: testFcmToken }).catch(() => {});
      await User.deleteMany({ id: { $in: [customerAId, customerBId].filter(Boolean) } }).catch(() => {});
      await mongoose.connection.close().catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('1. Firebase initialization handles missing service account safely without leaking secrets', () => {
    const prev = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    resetFirebaseForTests();

    const status = getFirebaseStatus();
    assert.strictEqual(status.ready, false);
    assert.ok(typeof status.error === 'string');

    if (prev !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_JSON = prev;
    resetFirebaseForTests();
  });

  test('2. Unauthenticated notification requests return 401 and customer cannot access admin status (403)', async () => {
    const unauthList = await fetch(`${baseUrl}/notifications`);
    assert.strictEqual(unauthList.status, 401);

    const unauthReg = await fetch(`${baseUrl}/notifications/register-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'abc' }),
    });
    assert.strictEqual(unauthReg.status, 401);

    const custStatus = await fetch(`${baseUrl}/notifications/status`, {
      headers: { Authorization: `Bearer ${customerAToken}` },
    });
    assert.strictEqual(custStatus.status, 403);
  });

  test('3. Device token registration, MongoDB persistence, and token cleanup on unregister', async () => {
    const regRes = await fetch(`${baseUrl}/notifications/register-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`,
      },
      body: JSON.stringify({
        token: testFcmToken,
        platform: 'android',
        deviceName: 'Pixel 8',
        appVersion: '1.0.0',
      }),
    });
    assert.strictEqual(regRes.status, 200);
    const regData = await regRes.json();
    assert.strictEqual(regData.success, true);

    if (mongoose.connection.readyState === 1) {
      const tokenDoc = await DeviceToken.findOne({ token: testFcmToken }).lean();
      assert.ok(tokenDoc);
      assert.strictEqual(tokenDoc.user_id, customerAId);
      assert.strictEqual(tokenDoc.is_active, true);
    }

    const unregRes = await fetch(`${baseUrl}/notifications/unregister-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`,
      },
      body: JSON.stringify({ token: testFcmToken }),
    });
    assert.strictEqual(unregRes.status, 200);

    if (mongoose.connection.readyState === 1) {
      const tokenDoc = await DeviceToken.findOne({ token: testFcmToken }).lean();
      assert.strictEqual(tokenDoc.is_active, false);
    }
  });

  test('4. Deduplication, MongoDB persistence, unread count, mark-as-read, cross-user 403, and delete', async () => {
    const dedupeKey = `e2e_dedupe_${Date.now()}`;
    const first = await sendNotificationToUser({
      userId: customerAId,
      role: 'customer',
      title: 'Booking Confirmed!',
      body: 'Stay confirmed at Hotel Sea Hawk.',
      type: 'booking_confirmed',
      category: 'booking',
      channel: 'bookings',
      entityType: 'booking',
      entityId: 'BK-TEST-1',
      dedupeKey,
    });
    assert.ok(first?.id);
    createdNotificationId = first.id;

    // Duplicate dedupeKey must not create a second notification
    const second = await sendNotificationToUser({
      userId: customerAId,
      role: 'customer',
      title: 'Booking Confirmed!',
      body: 'Duplicate attempt',
      type: 'booking_confirmed',
      category: 'booking',
      dedupeKey,
    });
    assert.strictEqual(second.id, createdNotificationId);

    const listRes = await fetch(`${baseUrl}/notifications`, {
      headers: { Authorization: `Bearer ${customerAToken}` },
    });
    assert.strictEqual(listRes.status, 200);
    const listData = await listRes.json();
    assert.strictEqual(listData.unreadCount, 1);
    assert.strictEqual(listData.notifications.length, 1);

    // Cross-user isolation (403)
    const crossRead = await fetch(`${baseUrl}/notifications/${createdNotificationId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${customerBToken}` },
    });
    assert.strictEqual(crossRead.status, 403);

    const crossDelete = await fetch(`${baseUrl}/notifications/${createdNotificationId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${customerBToken}` },
    });
    assert.strictEqual(crossDelete.status, 403);

    // Mark as read
    const readRes = await fetch(`${baseUrl}/notifications/${createdNotificationId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${customerAToken}` },
    });
    assert.strictEqual(readRes.status, 200);
    const readData = await readRes.json();
    assert.strictEqual(readData.notification.is_read, true);

    // Delete notification
    const delRes = await fetch(`${baseUrl}/notifications/${createdNotificationId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${customerAToken}` },
    });
    assert.strictEqual(delRes.status, 200);

    if (mongoose.connection.readyState === 1) {
      const deletedDoc = await Notification.findOne({ id: createdNotificationId }).lean();
      assert.strictEqual(deletedDoc, null);
    }
  });
});
