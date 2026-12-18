import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { db } from '../src/db/database.js';
import { User } from '../src/models/User.js';

describe('HotelHub Wishlist API & Persistence Suite', () => {
  let server;
  let baseUrl;
  let customerToken;
  let customerId;
  let otherCustomerToken;

  before(async () => {
    await db.initPromise;
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api`;

    const uniqueSuffix = Date.now();
    const reg1 = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Wishlist Tester A',
        email: `wishlist-a-${uniqueSuffix}@example.com`,
        password: 'Password@123',
        phone: '9876500001'
      })
    });
    const reg1Data = await reg1.json();
    assert.strictEqual(reg1.status, 201);
    customerToken = reg1Data.token;
    customerId = reg1Data.user.id;

    const reg2 = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Wishlist Tester B',
        email: `wishlist-b-${uniqueSuffix}@example.com`,
        password: 'Password@123',
        phone: '9876500002'
      })
    });
    const reg2Data = await reg2.json();
    assert.strictEqual(reg2.status, 201);
    otherCustomerToken = reg2Data.token;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1 && customerId) {
      await User.deleteMany({ id: { $in: [customerId] } }).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('1. Unauthenticated wishlist requests return 401', async () => {
    const getRes = await fetch(`${baseUrl}/wishlist`);
    assert.strictEqual(getRes.status, 401);

    const postRes = await fetch(`${baseUrl}/wishlist/HTL-001`, { method: 'POST' });
    assert.strictEqual(postRes.status, 401);

    const delRes = await fetch(`${baseUrl}/wishlist/HTL-001`, { method: 'DELETE' });
    assert.strictEqual(delRes.status, 401);
  });

  test('2. Authenticated customer can save a hotel and duplicates are prevented', async () => {
    const add1 = await fetch(`${baseUrl}/wishlist/HTL-001`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.strictEqual(add1.status, 200);
    const add1Data = await add1.json();
    assert.strictEqual(add1Data.success, true);
    assert.ok(add1Data.wishlistIds.includes('HTL-001'));

    // Duplicate add should not create duplicate IDs
    const add2 = await fetch(`${baseUrl}/wishlist/HTL-001`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.strictEqual(add2.status, 200);
    const add2Data = await add2.json();
    const countMatches = add2Data.wishlistIds.filter((id) => id === 'HTL-001').length;
    assert.strictEqual(countMatches, 1);

    if (mongoose.connection.readyState === 1) {
      const userDoc = await User.findOne({ id: customerId }).select('wishlist').lean();
      assert.ok(userDoc);
      assert.deepStrictEqual(userDoc.wishlist, ['HTL-001']);
    }
  });

  test('3. GET /api/wishlist returns saved hotel and isolates per user', async () => {
    const resA = await fetch(`${baseUrl}/wishlist`, {
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.strictEqual(resA.status, 200);
    const dataA = await resA.json();
    assert.strictEqual(dataA.success, true);
    assert.strictEqual(dataA.count, 1);
    assert.strictEqual(dataA.hotels[0].id, 'HTL-001');

    const resB = await fetch(`${baseUrl}/wishlist`, {
      headers: { Authorization: `Bearer ${otherCustomerToken}` }
    });
    assert.strictEqual(resB.status, 200);
    const dataB = await resB.json();
    assert.strictEqual(dataB.count, 0);
  });

  test('4. POST /api/wishlist/:hotelId returns 404 for unknown hotel', async () => {
    const res = await fetch(`${baseUrl}/wishlist/HTL-DOES-NOT-EXIST`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.strictEqual(res.status, 404);
  });

  test('5. DELETE /api/wishlist/:hotelId removes hotel from wishlist and MongoDB', async () => {
    const delRes = await fetch(`${baseUrl}/wishlist/HTL-001`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.strictEqual(delRes.status, 200);
    const delData = await delRes.json();
    assert.strictEqual(delData.success, true);
    assert.ok(!delData.wishlistIds.includes('HTL-001'));

    const getRes = await fetch(`${baseUrl}/wishlist`, {
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    const getData = await getRes.json();
    assert.strictEqual(getData.count, 0);

    if (mongoose.connection.readyState === 1) {
      const userDoc = await User.findOne({ id: customerId }).select('wishlist').lean();
      assert.deepStrictEqual(userDoc.wishlist, []);
    }
  });
});
