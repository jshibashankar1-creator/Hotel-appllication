import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { db } from '../src/db/database.js';
import { User } from '../src/models/User.js';
import { SupportTicket } from '../src/models/SupportTicket.js';

describe('HotelHub Support Ticket API & MongoDB Persistence Suite', () => {
  let server;
  let baseUrl;
  let customerAToken;
  let customerAId;
  let customerBToken;
  let customerBId;
  let createdTicketId;

  before(async () => {
    await db.initPromise;
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api`;

    const unique = Date.now();
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Support Tester A',
        email: `support-a-${unique}@example.com`,
        password: 'Password@123',
        phone: '9876511111'
      })
    });
    const dataA = await regA.json();
    assert.strictEqual(regA.status, 201);
    customerAToken = dataA.token;
    customerAId = dataA.user.id;

    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Support Tester B',
        email: `support-b-${unique}@example.com`,
        password: 'Password@123',
        phone: '9876522222'
      })
    });
    const dataB = await regB.json();
    assert.strictEqual(regB.status, 201);
    customerBToken = dataB.token;
    customerBId = dataB.user.id;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      if (createdTicketId) {
        await SupportTicket.deleteMany({ id: createdTicketId }).catch(() => {});
      }
      await User.deleteMany({ id: { $in: [customerAId, customerBId].filter(Boolean) } }).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('1. Unauthenticated support requests return 401', async () => {
    const getRes = await fetch(`${baseUrl}/support/tickets`);
    assert.strictEqual(getRes.status, 401);

    const postRes = await fetch(`${baseUrl}/support/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: 'Test', message: 'Help' })
    });
    assert.strictEqual(postRes.status, 401);
  });

  test('2. Creating a ticket without subject or message returns 400', async () => {
    const res = await fetch(`${baseUrl}/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ subject: '   ', message: '' })
    });
    assert.strictEqual(res.status, 400);
    const data = await res.json();
    assert.strictEqual(data.success, false);
  });

  test('3. Customer can create a support ticket and it persists in MongoDB', async () => {
    const res = await fetch(`${baseUrl}/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        subject: 'Early check-in request',
        category: 'Booking',
        booking_id: 'BK-9001',
        message: 'Can I check in at 10 AM?'
      })
    });
    assert.strictEqual(res.status, 201);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(data.ticket?.id);
    assert.strictEqual(data.ticket.category, 'Booking');
    assert.strictEqual(data.ticket.status, 'open');
    assert.strictEqual(data.ticket.booking_code, 'BK-9001');
    createdTicketId = data.ticket.id;

    if (mongoose.connection.readyState === 1) {
      const doc = await SupportTicket.findOne({ id: createdTicketId }).lean();
      assert.ok(doc, 'Ticket should exist in MongoDB SupportTicket collection');
      assert.strictEqual(doc.user_id, customerAId);
      assert.strictEqual(doc.subject, 'Early check-in request');
    }
  });

  test('4. GET /api/support/tickets returns own tickets and isolates across users', async () => {
    const resA = await fetch(`${baseUrl}/support/tickets`, {
      headers: { Authorization: `Bearer ${customerAToken}` }
    });
    assert.strictEqual(resA.status, 200);
    const dataA = await resA.json();
    assert.strictEqual(dataA.success, true);
    assert.ok(dataA.tickets.some((t) => t.id === createdTicketId));

    const resB = await fetch(`${baseUrl}/support/tickets`, {
      headers: { Authorization: `Bearer ${customerBToken}` }
    });
    assert.strictEqual(resB.status, 200);
    const dataB = await resB.json();
    assert.strictEqual(dataB.tickets.some((t) => t.id === createdTicketId), false);
  });

  test('5. Customer can reply to own ticket and other customers are blocked (403)', async () => {
    const replyA = await fetch(`${baseUrl}/support/tickets/${createdTicketId}/reply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ text: 'Thank you, waiting for confirmation.' })
    });
    assert.strictEqual(replyA.status, 200);
    const replyAData = await replyA.json();
    assert.strictEqual(replyAData.ticket.messages.length, 2);

    const replyB = await fetch(`${baseUrl}/support/tickets/${createdTicketId}/reply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerBToken}`
      },
      body: JSON.stringify({ text: 'Unauthorized reply' })
    });
    assert.strictEqual(replyB.status, 403);
  });
});
