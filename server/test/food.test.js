import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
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
const createdTestIds = [];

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
});

after(async () => {
  for (const id of createdTestIds) {
    db.deleteFoodItem(id);
  }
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
});
