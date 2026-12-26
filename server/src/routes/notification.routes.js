import { Router } from 'express';
import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { Notification } from '../models/Notification.js';
import { getFirebaseStatus } from '../config/firebase.js';
import {
  registerDeviceToken,
  unregisterDeviceToken,
  sendNotificationToUser,
} from '../services/notification.service.js';

const router = Router();

function isMongoReady() {
  return mongoose.connection.readyState === 1;
}

// POST /api/notifications/register-token
router.post('/register-token', authenticate, async (req, res) => {
  try {
    const { token, platform, deviceName, appVersion } = req.body || {};
    const cleanToken = String(token || '').trim();
    if (!cleanToken) {
      return res.status(400).json({ success: false, message: 'FCM device token is required.' });
    }

    const record = await registerDeviceToken({
      userId: req.user.id,
      role: req.user.role,
      token: cleanToken,
      platform: platform || 'android',
      deviceName: deviceName || '',
      appVersion: appVersion || '',
    });

    return res.status(200).json({
      success: true,
      message: 'Device token registered.',
      deviceToken: {
        id: record.id,
        platform: record.platform,
        is_active: record.is_active,
      },
    });
  } catch (err) {
    console.error('[Notifications] register-token error:', err);
    return res.status(500).json({ success: false, message: 'Failed to register device token.' });
  }
});

// DELETE /api/notifications/register-token (and POST alias for clients without DELETE body support)
async function handleUnregister(req, res) {
  try {
    const token = req.body?.token || req.query?.token;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Token is required.' });
    }
    await unregisterDeviceToken({ userId: req.user.id, token });
    return res.json({ success: true, message: 'Device token unregistered.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to unregister token.' });
  }
}
router.delete('/register-token', authenticate, handleUnregister);
router.post('/unregister-token', authenticate, handleUnregister);

// GET /api/notifications (User's own notifications only)
router.get('/', authenticate, async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    let notifications = [];
    let unreadCount = 0;

    if (isMongoReady()) {
      const [docs, unread] = await Promise.all([
        Notification.find({ user_id: req.user.id })
          .sort({ created_at: -1, createdAt: -1 })
          .limit(limit)
          .lean(),
        Notification.countDocuments({ user_id: req.user.id, is_read: false }),
      ]);
      notifications = docs;
      unreadCount = unread;
    } else {
      db.load();
      const userList = (db.data.notifications || []).filter((n) => n.user_id === req.user.id);
      unreadCount = userList.filter((n) => !n.is_read).length;
      notifications = userList.slice(0, limit);
    }

    return res.json({
      success: true,
      count: notifications.length,
      unreadCount,
      notifications,
    });
  } catch (err) {
    console.error('[Notifications] GET error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load notifications.' });
  }
});

// GET /api/notifications/unread-count
router.get('/unread-count', authenticate, async (req, res) => {
  try {
    let unreadCount = 0;
    if (isMongoReady()) {
      unreadCount = await Notification.countDocuments({ user_id: req.user.id, is_read: false });
    } else {
      db.load();
      unreadCount = (db.data.notifications || []).filter(
        (n) => n.user_id === req.user.id && !n.is_read
      ).length;
    }
    return res.json({ success: true, unreadCount });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to count unread notifications.' });
  }
});

// PATCH /api/notifications/read-all
router.patch('/read-all', authenticate, async (req, res) => {
  try {
    const now = new Date();
    if (isMongoReady()) {
      await Notification.updateMany(
        { user_id: req.user.id, is_read: false },
        { $set: { is_read: true, read_at: now } }
      );
    }
    db.transaction((data) => {
      if (!Array.isArray(data.notifications)) return false;
      data.notifications.forEach((n) => {
        if (n.user_id === req.user.id && !n.is_read) {
          n.is_read = true;
          n.read_at = now.toISOString();
        }
      });
      return true;
    });
    return res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to mark notifications as read.' });
  }
});

// PATCH /api/notifications/:id/read
router.patch('/:id/read', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const now = new Date();
    let updated = null;

    if (isMongoReady()) {
      const existing = await Notification.findOne({ id }).lean();
      if (existing && existing.user_id !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      if (existing) {
        updated = await Notification.findOneAndUpdate(
          { id, user_id: req.user.id },
          { $set: { is_read: true, read_at: now } },
          { new: true }
        ).lean();
      }
    }

    const localResult = db.transaction((data) => {
      if (!Array.isArray(data.notifications)) return null;
      const idx = data.notifications.findIndex((n) => n.id === id);
      if (idx === -1) return null;
      if (data.notifications[idx].user_id !== req.user.id) return { forbidden: true };
      data.notifications[idx].is_read = true;
      data.notifications[idx].read_at = now.toISOString();
      return data.notifications[idx];
    });

    if (localResult?.forbidden) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const finalDoc = updated || localResult;
    if (!finalDoc) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }

    return res.json({ success: true, notification: finalDoc });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to mark notification as read.' });
  }
});

// DELETE /api/notifications/:id
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    let deleted = false;

    if (isMongoReady()) {
      const existing = await Notification.findOne({ id }).lean();
      if (existing && existing.user_id !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      if (existing) {
        await Notification.deleteOne({ id, user_id: req.user.id });
        deleted = true;
      }
    }

    const localRes = db.transaction((data) => {
      if (!Array.isArray(data.notifications)) return { found: false };
      const idx = data.notifications.findIndex((n) => n.id === id);
      if (idx === -1) return { found: false };
      if (data.notifications[idx].user_id !== req.user.id) return { forbidden: true };
      data.notifications.splice(idx, 1);
      return { found: true };
    });

    if (localRes?.forbidden) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    if (!deleted && !localRes?.found) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }

    return res.json({ success: true, message: 'Notification deleted.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to delete notification.' });
  }
});

// GET /api/notifications/status (Admin diagnostics — never exposes private keys)
router.get('/status', authenticate, requireRole('super_admin', 'admin'), (req, res) => {
  return res.json({
    success: true,
    firebase: getFirebaseStatus(),
  });
});

// POST /api/notifications/test (Sends a test notification to the authenticated user only)
router.post('/test', authenticate, async (req, res) => {
  try {
    const title = String(req.body?.title || 'HotelHub Test Notification').trim();
    const body = String(req.body?.body || 'Push notifications are connected for your account.').trim();
    const notification = await sendNotificationToUser({
      userId: req.user.id,
      role: req.user.role,
      title,
      body,
      type: 'system_test',
      category: 'system',
      channel: 'default',
      data: { route: 'NotificationCenter' },
    });
    return res.status(201).json({ success: true, notification });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to send test notification.' });
  }
});

export default router;
