import { Router } from 'express';
import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { persistModelUpsert, SupportTicket } from '../db/mongoPersistence.js';
import {
  notifyAdminSupportTicket,
  notifyOwnerSupportRequest,
} from '../services/notification.service.js';

const router = Router();

// GET /api/support/tickets (Admin: all tickets, User: their tickets)
router.get('/tickets', authenticate, async (req, res) => {
  try {
    const isAdmin = ['super_admin', 'admin', 'support_admin'].includes(req.user.role);
    let tickets = [];

    if (mongoose.connection.readyState === 1) {
      const query = isAdmin ? {} : { user_id: req.user.id };
      tickets = await SupportTicket.find(query).sort({ created_at: -1, createdAt: -1 }).lean();
    } else {
      tickets = isAdmin ? db.getSupportTickets() : db.getSupportTickets(req.user.id);
    }

    return res.json({ success: true, count: tickets.length, tickets });
  } catch (err) {
    console.error('Support ticket fetch error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load support tickets.' });
  }
});

// POST /api/support/tickets (Create new inquiry)
router.post('/tickets', authenticate, async (req, res) => {
  try {
    const {
      subject: rawSubject,
      category,
      priority,
      message: rawMessage,
      booking_id,
      booking_code,
      hotel_id
    } = req.body || {};

    const subject = String(rawSubject || '').trim();
    const message = String(rawMessage || '').trim();
    const requestedBookingRef = String(booking_id || booking_code || '').trim();

    if (!subject || !message) {
      return res.status(400).json({ success: false, message: 'Subject and initial message are required.' });
    }

    const now = new Date();
    const timeStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

    const newTicket = db.transaction((data) => {
      const ticketId = `TCK-${Date.now().toString(36).toUpperCase()}`;
      const suffix = `${Date.now().toString(36).slice(-3).toUpperCase()}${Math.floor(100 + Math.random() * 900)}`;
      const ticketCode = `TCK-${suffix}`;

      let resolvedBookingCode = null;
      if (requestedBookingRef) {
        const b = (data.bookings || []).find(
          x => x.id === requestedBookingRef || x.booking_code === requestedBookingRef
        );
        if (b) resolvedBookingCode = b.booking_code;
      }

      const isAdmin = ['super_admin', 'admin', 'support_admin'].includes(req.user.role);

      const ticketObj = {
        id: ticketId,
        ticket_code: ticketCode,
        user_id: req.user.id,
        user_name: req.user.name || 'Guest',
        user_email: req.user.email || '',
        user_role: req.user.role || 'customer',
        booking_id: requestedBookingRef || null,
        booking_code: resolvedBookingCode || requestedBookingRef || null,
        hotel_id: hotel_id || null,
        subject,
        category: String(category || 'Other').trim() || 'Other',
        priority: priority || 'medium',
        status: 'open',
        messages: [
          {
            sender: isAdmin ? 'admin' : 'customer',
            sender_name: req.user.name || 'Guest',
            text: message,
            time: timeStr
          }
        ],
        created_at: new Date().toISOString()
      };
      if (!data.support_tickets) data.support_tickets = [];
      data.support_tickets.unshift(ticketObj);
      return ticketObj;
    });

    await persistModelUpsert(SupportTicket, { id: newTicket.id }, newTicket);

    notifyAdminSupportTicket(newTicket);
    if (newTicket.hotel_id) {
      notifyOwnerSupportRequest(newTicket);
    }

    return res.status(201).json({ success: true, message: 'Support ticket created.', ticket: newTicket });
  } catch (err) {
    console.error('Support ticket create persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist support ticket.' });
  }
});

// POST /api/support/tickets/:id/reply (Append message to thread)
router.post('/tickets/:id/reply', authenticate, async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    const new_status = req.body?.new_status;
    if (!text) {
      return res.status(400).json({ success: false, message: 'Message text is required.' });
    }

    const isSenderAdmin = ['super_admin', 'admin', 'support_admin'].includes(req.user.role);
    const now = new Date();
    const timeStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const newMsg = {
      sender: isSenderAdmin ? 'admin' : 'customer',
      sender_name: req.user.name || (isSenderAdmin ? 'Concierge' : 'Guest'),
      text,
      time: timeStr
    };

    let updatedTicket = null;
    if (mongoose.connection.readyState === 1) {
      const existing = await SupportTicket.findOne({
        $or: [{ id: req.params.id }, { ticket_code: req.params.id }]
      }).lean();
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Ticket not found.' });
      }
      if (!isSenderAdmin && existing.user_id !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Not authorized to reply to this ticket.' });
      }
      const nextStatus = new_status || (isSenderAdmin && existing.status === 'open' ? 'in_progress' : existing.status);
      updatedTicket = await SupportTicket.findOneAndUpdate(
        { id: existing.id },
        { $push: { messages: newMsg }, $set: { status: nextStatus } },
        { new: true }
      ).lean();
    }

    const localUpdated = db.transaction((data) => {
      const idx = (data.support_tickets || []).findIndex(t => t.id === req.params.id || t.ticket_code === req.params.id);
      if (idx !== -1) {
        if (!isSenderAdmin && data.support_tickets[idx].user_id !== req.user.id) {
          return { forbidden: true };
        }
        data.support_tickets[idx].messages.push(newMsg);
        if (new_status) {
          data.support_tickets[idx].status = new_status;
        } else if (isSenderAdmin && data.support_tickets[idx].status === 'open') {
          data.support_tickets[idx].status = 'in_progress';
        }
        return data.support_tickets[idx];
      }
      return null;
    });

    if (localUpdated?.forbidden) {
      return res.status(403).json({ success: false, message: 'Not authorized to reply to this ticket.' });
    }

    const finalTicket = updatedTicket || localUpdated;
    if (!finalTicket) {
      return res.status(404).json({ success: false, message: 'Ticket not found.' });
    }

    if (!updatedTicket) {
      await persistModelUpsert(SupportTicket, { id: finalTicket.id }, finalTicket);
    }

    return res.json({ success: true, message: 'Reply added to thread.', ticket: finalTicket });
  } catch (err) {
    console.error('Support ticket reply persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist support reply.' });
  }
});

// PUT & PATCH /api/support/tickets/:id/status (Admin updates status)
const handleTicketStatusUpdate = async (req, res) => {
  try {
    const { status } = req.body;
    if (!['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status.' });
    }

    let updatedTicket = null;
    if (mongoose.connection.readyState === 1) {
      updatedTicket = await SupportTicket.findOneAndUpdate(
        { $or: [{ id: req.params.id }, { ticket_code: req.params.id }] },
        { $set: { status } },
        { new: true }
      ).lean();
    }

    const localUpdated = db.transaction((data) => {
      const idx = (data.support_tickets || []).findIndex(t => t.id === req.params.id || t.ticket_code === req.params.id);
      if (idx !== -1) {
        data.support_tickets[idx].status = status;
        return data.support_tickets[idx];
      }
      return null;
    });

    const finalTicket = updatedTicket || localUpdated;
    if (!finalTicket) {
      return res.status(404).json({ success: false, message: 'Ticket not found.' });
    }

    if (!updatedTicket) {
      await persistModelUpsert(SupportTicket, { id: finalTicket.id }, finalTicket);
    }

    return res.json({ success: true, message: `Ticket marked as ${status.toUpperCase()}.`, ticket: finalTicket });
  } catch (err) {
    console.error('Support ticket status persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist support ticket status.' });
  }
};

router.put('/tickets/:id/status', authenticate, requireRole('super_admin', 'admin', 'support_admin'), handleTicketStatusUpdate);
router.patch('/tickets/:id/status', authenticate, requireRole('super_admin', 'admin', 'support_admin'), handleTicketStatusUpdate);

export default router;
