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
import { JWT_SECRET } from '../src/middleware/auth.js';

let server;
let baseUrl;
let custToken;
let testUserId;

before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api`;
      resolve();
    });
  });

  testUserId = `USR-PHOTO-TEST-${Date.now()}`;
  db.transaction((data) => {
    data.users.push({
      id: testUserId,
      name: 'Photo Test User',
      email: `${testUserId.toLowerCase()}@test.local`,
      password: 'hashed_password_secret',
      role: 'customer',
      status: 'active',
      phone: '9876543210',
      avatar: '',
    });
  });
  custToken = jwt.sign({ userId: testUserId }, JWT_SECRET, { expiresIn: '1h' });
});

after(async () => {
  db.transaction((data) => {
    data.users = data.users.filter((u) => u.id !== testUserId);
  });
  await new Promise((resolve) => {
    if (server) server.close(resolve);
    else resolve();
  });
});

describe('Customer Profile Photo Upload & Persistence Suite', () => {
  test('1. POST /api/uploads/profile-photo rejects unauthenticated requests (401)', async () => {
    const res = await fetch(`${baseUrl}/uploads/profile-photo`, { method: 'POST' });
    assert.strictEqual(res.status, 401);
  });

  test('2. POST /api/uploads/profile-photo rejects missing image file (400)', async () => {
    const res = await fetch(`${baseUrl}/uploads/profile-photo`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.message, /expected field "image"/i);
  });

  test('2b. POST /api/uploads/profile-photo rejects non-image file type (400)', async () => {
    const fd = new FormData();
    fd.append('image', new Blob(['not an image'], { type: 'text/plain' }), 'notes.txt');
    const res = await fetch(`${baseUrl}/uploads/profile-photo`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}` },
      body: fd,
    });
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.message, /invalid file type/i);
  });

  test('2c. POST /api/uploads/profile-photo accepts real multipart image File/Blob in field "image"', async () => {
    // Minimal 1x1 PNG bytes
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );
    const fd = new FormData();
    fd.append('image', new Blob([pngBytes], { type: 'image/png' }), 'avatar.png');
    const res = await fetch(`${baseUrl}/uploads/profile-photo`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}` },
      body: fd,
    });
    const body = await res.json();
    // Confirms Multer parsed req.file from field "image" (never 400 missing-image error)
    assert.notStrictEqual(res.status, 400, `Unexpected 400 validation failure: ${body.message}`);
    assert.ok(
      res.status === 200 || /cloudinary/i.test(body.message || ''),
      `Expected Cloudinary upload or config response, got HTTP ${res.status}: ${body.message}`
    );
  });

  test('3. PUT /api/auth/profile updates own avatar, does not leak password, and supports removing photo', async () => {
    const avatarUrl = 'https://res.cloudinary.com/demo/image/upload/v1/hotelhub/profiles/sample.jpg';
    const putRes = await fetch(`${baseUrl}/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${custToken}`,
      },
      body: JSON.stringify({ avatar: avatarUrl }),
    });
    assert.strictEqual(putRes.status, 200);
    const putBody = await putRes.json();
    assert.strictEqual(putBody.success, true);
    assert.strictEqual(putBody.user.avatar, avatarUrl);
    assert.strictEqual(putBody.user.password, undefined);

    const getRes = await fetch(`${baseUrl}/auth/profile`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.strictEqual(getRes.status, 200);
    const getBody = await getRes.json();
    assert.strictEqual(getBody.user.avatar, avatarUrl);

    // Remove photo
    const remRes = await fetch(`${baseUrl}/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${custToken}`,
      },
      body: JSON.stringify({ avatar: '' }),
    });
    assert.strictEqual(remRes.status, 200);
    assert.strictEqual((await remRes.json()).user.avatar, '');
  });
});
