import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB } from '../src/db/mongo.js';
import { Payment } from '../src/models/Payment.js';
import { getRazorpayCredentials, formatRazorpayError } from '../src/utils/razorpay.js';

describe('Razorpay Credential Sanitizer & Error Formatting', () => {
  test('1. Strips surrounding quotes and whitespace from env credentials', () => {
    const prevId = process.env.RAZORPAY_KEY_ID;
    const prevSec = process.env.RAZORPAY_KEY_SECRET;

    process.env.RAZORPAY_KEY_ID = '  "rzp_test_ExampleKey123"  ';
    process.env.RAZORPAY_KEY_SECRET = " 'SecretValue987' ";

    const creds = getRazorpayCredentials();
    assert.strictEqual(creds.keyId, 'rzp_test_ExampleKey123');
    assert.strictEqual(creds.keySecret, 'SecretValue987');

    if (prevId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = prevId;
    if (prevSec === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevSec;
  });

  test('2. Missing credentials throws RAZORPAY_MISSING_CONFIG (500)', () => {
    const prevId = process.env.RAZORPAY_KEY_ID;
    const prevSec = process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    assert.throws(
      () => getRazorpayCredentials(),
      (err) => err.code === 'RAZORPAY_MISSING_CONFIG' && err.statusCode === 500
    );

    if (prevId !== undefined) process.env.RAZORPAY_KEY_ID = prevId;
    if (prevSec !== undefined) process.env.RAZORPAY_KEY_SECRET = prevSec;
  });

  test('3. 401 Razorpay error formats safe message without exposing secret', () => {
    const formatted = formatRazorpayError({
      statusCode: 401,
      error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' },
    });
    assert.strictEqual(formatted.statusCode, 401);
    assert.strictEqual(formatted.errorCode, 'BAD_REQUEST_ERROR');
    assert.match(formatted.message, /Razorpay authentication failed/i);
  });

  test('4. POST /api/payments/webhook verifies rawBody HMAC SHA256 signature', async () => {
    const prevWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_12345';

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const url = `http://127.0.0.1:${port}/api/payments/webhook`;

    try {
      const rawBody = '{\n  "event": "order.paid",\n  "payload": {}\n}';
      const validSig = crypto
        .createHmac('sha256', 'whsec_test_12345')
        .update(rawBody)
        .digest('hex');

      const badRes = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': 'invalid_sig',
        },
        body: rawBody,
      });
      assert.strictEqual(badRes.status, 400);

      const okRes = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': validSig,
        },
        body: rawBody,
      });
      assert.strictEqual(okRes.status, 200);
      const data = await okRes.json();
      assert.strictEqual(data.status, 'ok');
    } finally {
      await new Promise((resolve) => server.close(resolve));
      if (prevWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
      else process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret;
    }
  });

  test('5. Multiple Payment records without transaction_id persist without E11000', async () => {
    await connectDB();
    if (mongoose.connection.readyState !== 1) return;

    const p1 = `PAY-NULL-TEST-1-${Date.now()}`;
    const p2 = `PAY-NULL-TEST-2-${Date.now()}`;
    try {
      await Payment.findOneAndUpdate(
        { id: p1 },
        {
          $set: {
            id: p1,
            customer_id: 'USR-TEST',
            customer_name: 'Test Guest',
            amount: 1000,
            payment_method: 'Pay at Hotel (Check-in)',
            status: 'pending',
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
      await Payment.findOneAndUpdate(
        { id: p2 },
        {
          $set: {
            id: p2,
            customer_id: 'USR-TEST',
            customer_name: 'Test Guest',
            amount: 2000,
            payment_method: 'Pay at Hotel (Check-in)',
            status: 'pending',
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
      const count = await Payment.countDocuments({ id: { $in: [p1, p2] } });
      assert.strictEqual(count, 2);
    } finally {
      await Payment.deleteMany({ id: { $in: [p1, p2] } }).catch(() => {});
      await mongoose.connection.close().catch(() => {});
    }
  });
});
