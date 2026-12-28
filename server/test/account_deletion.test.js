import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';
import { db } from '../src/db/database.js';

let server;
let baseUrl;

async function req(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const ct = res.headers.get('content-type') || '';
  const body = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, headers: res.headers, body };
}

describe('Bengal Stay Account Deletion & Google Play Compliance Suite', () => {
  const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const testEmail = `del_test_${uniqueSuffix}@example.com`;
  const webEmail = `del_web_${uniqueSuffix}@example.com`;
  const password = 'TestPassword123!';
  let token = '';
  let secondSessionToken = '';
  let userId = '';

  before(async () => {
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Delete Test Customer',
        email: testEmail,
        phone: '+919876500111',
        password,
      }),
    });
    assert.equal(reg.status, 201);
    token = reg.body.token;
    userId = reg.body.user.id;

    // Issue a second independent session JWT for the same user
    const login2 = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: testEmail, password }),
    });
    assert.equal(login2.status, 200);
    secondSessionToken = login2.body.token;

    // Seed a booking, payment, review, and support ticket for retention/cleanup assertions
    db.transaction((data) => {
      data.bookings.push({
        id: `BKG-DEL-${uniqueSuffix}`,
        customer_id: userId,
        customer_name: 'Delete Test Customer',
        customer_email: testEmail,
        customer_phone: '+919876500111',
        hotel_id: 'HTL-001',
        total_amount: 5000,
        status: 'confirmed',
      });
      data.payments.push({
        id: `PAY-DEL-${uniqueSuffix}`,
        booking_id: `BKG-DEL-${uniqueSuffix}`,
        customer_id: userId,
        customer_name: 'Delete Test Customer',
        amount: 5000,
        status: 'successful',
      });
      data.reviews.push({
        id: `REV-DEL-${uniqueSuffix}`,
        hotel_id: 'HTL-001',
        customer_id: userId,
        customer_name: 'Delete Test Customer',
        rating: 5,
        comment: 'Great stay!',
      });
      if (!Array.isArray(data.support_tickets)) data.support_tickets = [];
      data.support_tickets.push({
        id: `TKT-DEL-${uniqueSuffix}`,
        user_id: userId,
        subject: 'Help',
        message: 'Test ticket',
      });
    });
  });

  after(async () => {
    db.transaction((data) => {
      data.bookings = (data.bookings || []).filter((b) => b.id !== `BKG-DEL-${uniqueSuffix}`);
      data.payments = (data.payments || []).filter((p) => p.id !== `PAY-DEL-${uniqueSuffix}`);
      data.reviews = (data.reviews || []).filter((r) => r.id !== `REV-DEL-${uniqueSuffix}`);
      data.support_tickets = (data.support_tickets || []).filter((t) => t.id !== `TKT-DEL-${uniqueSuffix}`);
    });
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('1. GET /delete-account returns 200 HTML with Bengal Stay branding & accurate retention policy', async () => {
    const res = await req('/delete-account');
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').includes('text/html'));
    assert.ok(res.body.includes('Bengal Stay'));
    assert.ok(res.body.includes('/api/auth/delete-account-web'));
    assert.ok(!res.body.includes('7 Years') && !res.body.includes('7 years'));
  });

  it('2. POST /api/auth/delete-account-web validates input, prevents enumeration, and deletes verified user', async () => {
    const bad = await req('/api/auth/delete-account-web', {
      method: 'POST',
      body: JSON.stringify({ email: 'not-an-email', password: '', confirmation: 'DELETE' }),
    });
    assert.equal(bad.status, 400);

    const unknown = await req('/api/auth/delete-account-web', {
      method: 'POST',
      body: JSON.stringify({
        email: 'nonexistent_random_999@example.com',
        password: 'WrongPassword!',
        confirmation: 'DELETE',
      }),
    });
    const wrongPass = await req('/api/auth/delete-account-web', {
      method: 'POST',
      body: JSON.stringify({
        email: testEmail,
        password: 'WrongPassword!',
        confirmation: 'DELETE',
      }),
    });
    assert.equal(unknown.status, 401);
    assert.equal(wrongPass.status, 401);
    assert.equal(unknown.body.message, wrongPass.body.message);

    // Register a separate user and delete it via the public web endpoint
    const webReg = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Web Delete User',
        email: webEmail,
        phone: '+919876500222',
        password,
      }),
    });
    assert.equal(webReg.status, 201);
    const webUserId = webReg.body.user.id;
    const webToken = webReg.body.token;

    const webDel = await req('/api/auth/delete-account-web', {
      method: 'POST',
      body: JSON.stringify({ email: webEmail, password, confirmation: 'DELETE' }),
    });
    assert.equal(webDel.status, 200);
    assert.equal(webDel.body.success, true);
    assert.equal(db.getUserById(webUserId), undefined);

    const meWebAfter = await req('/api/auth/me', {
      headers: { Authorization: `Bearer ${webToken}` },
    });
    assert.equal(meWebAfter.status, 401);
  });

  it('3. Unauthenticated DELETE /api/auth/account is rejected with 401', async () => {
    const res = await req('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirm: true }),
    });
    assert.equal(res.status, 401);
  });

  it('4. Missing or invalid confirmation is rejected with 400', async () => {
    const res = await req('/api/auth/account', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirm: false }),
    });
    assert.equal(res.status, 400);
  });

  it('5. IDOR attempt targeting another userId is rejected with 403', async () => {
    const res = await req('/api/auth/account', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirm: true, userId: 'USR-SOMEONE-ELSE' }),
    });
    assert.equal(res.status, 403);
  });

  it('6. Confirmed DELETE /api/auth/account deletes profile, retains anonymized financial records, and invalidates ALL tokens', async () => {
    const res = await req('/api/auth/account', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirm: true, confirmation: 'DELETE' }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    // User & support ticket removed
    assert.equal(db.getUserById(userId), undefined);
    assert.equal(
      (db.data.support_tickets || []).some((t) => t.id === `TKT-DEL-${uniqueSuffix}`),
      false
    );

    // Booking, Payment & Review retained and anonymized
    const booking = (db.data.bookings || []).find((b) => b.id === `BKG-DEL-${uniqueSuffix}`);
    assert.ok(booking);
    assert.equal(booking.customer_name, 'Deleted User');
    assert.equal(booking.customer_email, 'deleted@anonymized.local');

    const payment = (db.data.payments || []).find((p) => p.id === `PAY-DEL-${uniqueSuffix}`);
    assert.ok(payment);
    assert.equal(payment.customer_name, 'Deleted User');

    const review = (db.data.reviews || []).find((r) => r.id === `REV-DEL-${uniqueSuffix}`);
    assert.ok(review);
    assert.equal(review.customer_name, 'Deleted User');

    // ALL tokens invalidated — primary token, second device token, and repeated DELETE all return 401
    const mePrimary = await req('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(mePrimary.status, 401);

    const meSecondDevice = await req('/api/auth/me', {
      headers: { Authorization: `Bearer ${secondSessionToken}` },
    });
    assert.equal(meSecondDevice.status, 401);

    const repeatDel = await req('/api/auth/account', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirm: true }),
    });
    assert.equal(repeatDel.status, 401);
  });
});
