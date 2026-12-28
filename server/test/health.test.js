import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';

describe('HotelHub Health & Uptime Monitoring Suite', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('1. GET /api/health returns HTTP 200 with uptime, timestamp, status, and mongodb fields', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('cache-control'), 'no-store');

    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.service, 'hotelhub-api');
    assert.strictEqual(data.status, 'healthy');
    assert.strictEqual(typeof data.uptime, 'number');
    assert.ok(data.uptime >= 0);
    assert.ok(!Number.isNaN(Date.parse(data.timestamp)));
    assert.ok(data.mongodb && typeof data.mongodb.connected === 'boolean');
    assert.ok(typeof data.mongodb.state === 'string');
  });

  test('2. HEAD /api/health returns HTTP 200 for UptimeRobot HEAD monitors', async () => {
    const res = await fetch(`${baseUrl}/api/health`, { method: 'HEAD' });
    assert.strictEqual(res.status, 200);
  });

  test('3. GET / returns HTTP 200 so root-URL monitors do not report 404 DOWN', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.status, 'healthy');
  });

  test('4. GET /privacy-policy returns HTTP 200 text/html with Google Play disclosures', async () => {
    const res = await fetch(`${baseUrl}/privacy-policy`);
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/i);
    const html = await res.text();
    assert.match(html, /Bengal Stay/);
    assert.match(html, /com\.hotelhub\.digha/);
    assert.match(html, /Razorpay/);
    assert.match(html, /Firebase Cloud Messaging/);
  });
});
