import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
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
});
