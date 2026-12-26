import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { Notification } from '../models/Notification.js';
import { DeviceToken } from '../models/DeviceToken.js';
import { User } from '../models/User.js';
import { Hotel } from '../models/Hotel.js';
import { getFirebaseMessaging } from '../config/firebase.js';

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
]);

function isMongoReady() {
  return mongoose.connection.readyState === 1;
}

function ensureLocalNotificationStores() {
  db.load();
  if (!Array.isArray(db.data.notifications)) db.data.notifications = [];
  if (!Array.isArray(db.data.device_tokens)) db.data.device_tokens = [];
}

function stringifyDataPayload(data = {}) {
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null) continue;
    out[String(k)] = typeof v === 'string' ? v : JSON.stringify(v);
  }
  return out;
}

export async function registerDeviceToken({
  userId,
  role = 'customer',
  token,
  platform = 'android',
  deviceName = '',
  appVersion = '',
}) {
  const cleanToken = String(token || '').trim();
  if (!userId || !cleanToken) {
    throw new Error('userId and FCM token are required.');
  }

  const now = new Date();
  const normalizedPlatform = ['android', 'ios', 'web'].includes(platform) ? platform : 'android';
  const id = `DTK-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

  let savedDoc = null;
  if (isMongoReady()) {
    savedDoc = await DeviceToken.findOneAndUpdate(
      { token: cleanToken },
      {
        $set: {
          user_id: String(userId),
          role: String(role || 'customer'),
          platform: normalizedPlatform,
          device_name: String(deviceName || ''),
          app_version: String(appVersion || ''),
          is_active: true,
          last_seen_at: now,
        },
        $setOnInsert: {
          id,
          token: cleanToken,
          created_at: now,
        },
      },
      { upsert: true, new: true }
    ).lean();
  }

  db.transaction((data) => {
    if (!Array.isArray(data.device_tokens)) data.device_tokens = [];
    const idx = data.device_tokens.findIndex((t) => t.token === cleanToken);
    const entry = {
      id: idx !== -1 ? data.device_tokens[idx].id : id,
      user_id: String(userId),
      role: String(role || 'customer'),
      token: cleanToken,
      platform: normalizedPlatform,
      device_name: String(deviceName || ''),
      app_version: String(appVersion || ''),
      is_active: true,
      last_seen_at: now.toISOString(),
      created_at: idx !== -1 ? data.device_tokens[idx].created_at : now.toISOString(),
    };
    if (idx !== -1) data.device_tokens[idx] = entry;
    else data.device_tokens.push(entry);
    return entry;
  });

  return savedDoc || { id, user_id: String(userId), token: cleanToken, platform: normalizedPlatform, is_active: true };
}

export async function unregisterDeviceToken({ userId, token }) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return { removed: false };

  if (isMongoReady()) {
    const query = userId ? { token: cleanToken, user_id: String(userId) } : { token: cleanToken };
    await DeviceToken.updateMany(query, { $set: { is_active: false } });
  }

  db.transaction((data) => {
    if (!Array.isArray(data.device_tokens)) return false;
    data.device_tokens.forEach((t) => {
      if (t.token === cleanToken && (!userId || t.user_id === String(userId))) {
        t.is_active = false;
      }
    });
    return true;
  });

  return { removed: true };
}

async function cleanupInvalidTokens(tokens = []) {
  if (!tokens.length) return;
  if (isMongoReady()) {
    await DeviceToken.updateMany(
      { token: { $in: tokens } },
      { $set: { is_active: false } }
    ).catch(() => {});
  }
  db.transaction((data) => {
    if (!Array.isArray(data.device_tokens)) return false;
    data.device_tokens.forEach((t) => {
      if (tokens.includes(t.token)) t.is_active = false;
    });
    return true;
  });
}

async function getActiveTokensForUser(userId) {
  const tokenSet = new Set();

  if (isMongoReady()) {
    const docs = await DeviceToken.find({ user_id: String(userId), is_active: true })
      .select('token')
      .lean();
    for (const d of docs) {
      if (d?.token) tokenSet.add(d.token);
    }
  }

  ensureLocalNotificationStores();
  for (const t of db.data.device_tokens) {
    if (t.user_id === String(userId) && t.is_active !== false && t.token) {
      tokenSet.add(t.token);
    }
  }

  return Array.from(tokenSet);
}

export async function sendNotificationToUser({
  userId,
  role = 'customer',
  title,
  body,
  type = 'system',
  category = 'system',
  channel = 'default',
  entityType = null,
  entityId = null,
  hotelId = null,
  data = {},
  dedupeKey = null,
}) {
  if (!userId || !title || !body) return null;

  const cleanUserId = String(userId);
  const cleanDedupe = dedupeKey ? `${cleanUserId}:${String(dedupeKey)}` : null;

  // Duplicate check
  if (cleanDedupe) {
    if (isMongoReady()) {
      const existing = await Notification.findOne({ dedupe_key: cleanDedupe }).lean();
      if (existing) return existing;
    }
    ensureLocalNotificationStores();
    const existingLocal = db.data.notifications.find((n) => n.dedupe_key === cleanDedupe);
    if (existingLocal) return existingLocal;
  }

  const now = new Date();
  const id = `NTF-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

  const payloadData = {
    notificationId: id,
    type: String(type),
    category: String(category),
    entityType: entityType ? String(entityType) : '',
    entityId: entityId ? String(entityId) : '',
    hotelId: hotelId ? String(hotelId) : '',
    ...data,
  };

  const doc = {
    id,
    user_id: cleanUserId,
    role: String(role || 'customer'),
    title: String(title),
    body: String(body),
    type: String(type),
    category: String(category),
    channel: String(channel || 'default'),
    entity_type: entityType ? String(entityType) : null,
    entity_id: entityId ? String(entityId) : null,
    hotel_id: hotelId ? String(hotelId) : null,
    data: payloadData,
    ...(cleanDedupe ? { dedupe_key: cleanDedupe } : {}),
    is_read: false,
    read_at: null,
    push_sent: false,
    push_error: null,
    created_at: now.toISOString(),
  };

  if (isMongoReady()) {
    try {
      await Notification.create({
        ...doc,
        created_at: now,
      });
    } catch (err) {
      if (err?.code === 11000 && cleanDedupe) {
        return Notification.findOne({ dedupe_key: cleanDedupe }).lean();
      }
      console.warn('[FCM] MongoDB notification persist warning:', err.message);
    }
  }

  db.transaction((store) => {
    if (!Array.isArray(store.notifications)) store.notifications = [];
    if (cleanDedupe && store.notifications.some((n) => n.dedupe_key === cleanDedupe)) {
      return false;
    }
    store.notifications.unshift(doc);
    return true;
  });

  // Deliver via FCM if Firebase Admin is configured and user has active tokens
  const messaging = getFirebaseMessaging();
  const tokens = await getActiveTokensForUser(cleanUserId);

  if (messaging && tokens.length > 0) {
    try {
      const response = await messaging.sendEachForMulticast({
        tokens,
        notification: {
          title: doc.title,
          body: doc.body,
        },
        data: stringifyDataPayload(payloadData),
        android: {
          priority: 'high',
          notification: {
            channelId: doc.channel || 'default',
            sound: 'default',
            clickAction: 'OPEN_NOTIFICATION',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
            },
          },
        },
      });

      const invalidTokens = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success && INVALID_TOKEN_CODES.has(resp.error?.code)) {
          invalidTokens.push(tokens[idx]);
        }
      });
      if (invalidTokens.length > 0) {
        await cleanupInvalidTokens(invalidTokens);
      }

      const pushSuccess = response.successCount > 0;
      const firstErr = response.responses.find((r) => !r.success)?.error?.message || null;
      doc.push_sent = pushSuccess;
      doc.push_error = pushSuccess ? null : firstErr;

      if (isMongoReady()) {
        await Notification.updateOne(
          { id: doc.id },
          { $set: { push_sent: doc.push_sent, push_error: doc.push_error } }
        ).catch(() => {});
      }
    } catch (err) {
      doc.push_error = err.message;
      console.warn('[FCM] Push delivery warning:', err.message);
    }
  }

  return doc;
}

async function resolveHotelStaffUsers(hotelId) {
  const userMap = new Map();
  if (!hotelId) return [];

  if (isMongoReady()) {
    const hotel = await Hotel.findOne({ id: String(hotelId) }).select('owner_id').lean();
    if (hotel?.owner_id) {
      const owner = await User.findOne({ id: String(hotel.owner_id) }).select('id role').lean();
      if (owner) userMap.set(owner.id, owner);
    }
    const staff = await User.find({
      hotel_id: String(hotelId),
      role: { $in: ['owner', 'hotel_admin'] },
      status: 'active',
    }).select('id role').lean();
    staff.forEach((u) => userMap.set(u.id, u));
  }

  db.load();
  const localHotel = (db.data.hotels || []).find((h) => h.id === String(hotelId));
  if (localHotel?.owner_id) {
    const localOwner = (db.data.users || []).find((u) => u.id === String(localHotel.owner_id));
    if (localOwner) userMap.set(localOwner.id, { id: localOwner.id, role: localOwner.role });
  }
  for (const u of db.data.users || []) {
    if (u.hotel_id === String(hotelId) && ['owner', 'hotel_admin'].includes(u.role) && u.status === 'active') {
      userMap.set(u.id, { id: u.id, role: u.role });
    }
  }

  return Array.from(userMap.values());
}

async function resolvePlatformAdmins(roles = ['super_admin', 'admin']) {
  const userMap = new Map();
  if (isMongoReady()) {
    const admins = await User.find({
      role: { $in: roles },
      status: 'active',
    }).select('id role').lean();
    admins.forEach((u) => userMap.set(u.id, u));
  }
  db.load();
  for (const u of db.data.users || []) {
    if (roles.includes(u.role) && u.status === 'active') {
      userMap.set(u.id, { id: u.id, role: u.role });
    }
  }
  return Array.from(userMap.values());
}

export async function notifyHotelStaff({ hotelId, ...rest }) {
  const staff = await resolveHotelStaffUsers(hotelId);
  return Promise.all(
    staff.map((u) =>
      sendNotificationToUser({
        userId: u.id,
        role: u.role,
        hotelId,
        ...rest,
      }).catch(() => null)
    )
  );
}

export async function notifyPlatformAdmins({ roles = ['super_admin', 'admin'], ...rest }) {
  const admins = await resolvePlatformAdmins(roles);
  return Promise.all(
    admins.map((u) =>
      sendNotificationToUser({
        userId: u.id,
        role: u.role,
        ...rest,
      }).catch(() => null)
    )
  );
}

// ============================================================================
// DOMAIN NOTIFICATION HELPERS (Safe non-throwing wrappers)
// ============================================================================

export async function notifyBookingConfirmed(booking) {
  if (!booking?.customer_id) return;
  try {
    await sendNotificationToUser({
      userId: booking.customer_id,
      role: 'customer',
      title: 'Booking Confirmed!',
      body: `Your stay at ${booking.hotel_name || 'your hotel'} (${booking.booking_code || booking.id}) is confirmed for ${booking.check_in_date}.`,
      type: 'booking_confirmed',
      category: 'booking',
      channel: 'bookings',
      entityType: 'booking',
      entityId: booking.id,
      hotelId: booking.hotel_id,
      data: { route: 'BookingDetails', bookingId: booking.id },
      dedupeKey: `booking_confirmed:${booking.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyBookingConfirmed warning:', err.message);
  }
}

export async function notifyBookingCancelled(booking, refundAmount = 0) {
  if (!booking?.customer_id) return;
  try {
    const refundText = refundAmount > 0 ? ` Refund of ₹${refundAmount} has been initiated.` : '';
    await sendNotificationToUser({
      userId: booking.customer_id,
      role: 'customer',
      title: 'Booking Cancelled',
      body: `Your booking ${booking.booking_code || booking.id} at ${booking.hotel_name || 'the hotel'} has been cancelled.${refundText}`,
      type: 'booking_cancelled',
      category: 'booking',
      channel: 'bookings',
      entityType: 'booking',
      entityId: booking.id,
      hotelId: booking.hotel_id,
      data: { route: 'BookingDetails', bookingId: booking.id },
      dedupeKey: `booking_cancelled:${booking.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyBookingCancelled warning:', err.message);
  }
}

export async function notifyPaymentStatus({ userId, bookingId = null, foodOrderId = null, hotelId = null, amount = 0, success = true, reason = '' }) {
  if (!userId) return;
  try {
    const entityType = foodOrderId ? 'food_order' : 'booking';
    const entityId = foodOrderId || bookingId;
    await sendNotificationToUser({
      userId,
      role: 'customer',
      title: success ? 'Payment Successful' : 'Payment Failed',
      body: success
        ? `Payment of ₹${amount} was received successfully.`
        : `Payment of ₹${amount} failed${reason ? `: ${reason}` : '. Please retry.'}`,
      type: success ? 'payment_success' : 'payment_failed',
      category: 'payment',
      channel: 'payments',
      entityType,
      entityId,
      hotelId,
      data: {
        route: foodOrderId ? 'MyFoodOrders' : 'BookingDetails',
        bookingId: bookingId || '',
        foodOrderId: foodOrderId || '',
      },
      dedupeKey: `${success ? 'payment_success' : 'payment_failed'}:${entityId || Date.now()}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyPaymentStatus warning:', err.message);
  }
}

export async function notifyRefundUpdate({ userId, bookingId, hotelId, refundId, amount, status = 'initiated' }) {
  if (!userId) return;
  try {
    await sendNotificationToUser({
      userId,
      role: 'customer',
      title: `Refund ${status === 'processed' ? 'Completed' : 'Initiated'}`,
      body: `Refund of ₹${amount} for booking ${bookingId} is ${status}.`,
      type: 'refund_update',
      category: 'refund',
      channel: 'payments',
      entityType: 'booking',
      entityId: bookingId,
      hotelId,
      data: { route: 'BookingDetails', bookingId, refundId },
      dedupeKey: `refund:${refundId}:${status}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyRefundUpdate warning:', err.message);
  }
}

export async function notifyCheckInReminder(booking) {
  if (!booking?.customer_id) return;
  try {
    await sendNotificationToUser({
      userId: booking.customer_id,
      role: 'customer',
      title: 'Check-In Reminder',
      body: `Your stay at ${booking.hotel_name || 'your hotel'} begins on ${booking.check_in_date}. Have a wonderful trip!`,
      type: 'checkin_reminder',
      category: 'booking',
      channel: 'bookings',
      entityType: 'booking',
      entityId: booking.id,
      hotelId: booking.hotel_id,
      data: { route: 'BookingDetails', bookingId: booking.id },
      dedupeKey: `checkin_reminder:${booking.id}:${booking.check_in_date}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyCheckInReminder warning:', err.message);
  }
}

export async function notifyFoodOrderStatus(order, statusOverride = null) {
  if (!order?.customerId) return;
  try {
    const status = String(statusOverride || order.orderStatus || order.status || 'Placed');
    const normalized = status.toLowerCase();
    const titles = {
      placed: 'Food Order Placed',
      accepted: 'Food Order Accepted',
      confirmed: 'Food Order Accepted',
      preparing: 'Kitchen is Preparing Your Food',
      ready: 'Your Food Order is Ready!',
      delivered: 'Food Order Delivered',
      cancelled: 'Food Order Cancelled',
    };
    const title = titles[normalized] || `Food Order ${status}`;
    const orderId = order.orderId || order.id;

    await sendNotificationToUser({
      userId: order.customerId,
      role: 'customer',
      title,
      body: `Order ${orderId} from ${order.hotelName || 'hotel kitchen'} is now ${status}.`,
      type: `food_${normalized}`,
      category: 'food',
      channel: 'food_orders',
      entityType: 'food_order',
      entityId: orderId,
      hotelId: order.hotelId,
      data: { route: 'MyFoodOrders', foodOrderId: orderId },
      dedupeKey: `food_${normalized}:${orderId}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyFoodOrderStatus warning:', err.message);
  }
}

export async function notifyOwnerNewBooking(booking) {
  if (!booking?.hotel_id) return;
  try {
    await notifyHotelStaff({
      hotelId: booking.hotel_id,
      title: 'New Hotel Booking Received',
      body: `${booking.customer_name || 'A guest'} booked ${booking.room_name || 'a room'} (${booking.booking_code || booking.id}) for ₹${booking.total_amount}.`,
      type: 'owner_new_booking',
      category: 'booking',
      channel: 'bookings',
      entityType: 'booking',
      entityId: booking.id,
      dedupeKey: `owner_new_booking:${booking.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyOwnerNewBooking warning:', err.message);
  }
}

export async function notifyOwnerNewFoodOrder(order) {
  if (!order?.hotelId) return;
  try {
    const orderId = order.orderId || order.id;
    await notifyHotelStaff({
      hotelId: order.hotelId,
      title: 'New Food Order Received',
      body: `${order.customerName || 'Guest'} placed food order ${orderId} for ₹${order.totalAmount}.`,
      type: 'owner_new_food_order',
      category: 'food',
      channel: 'food_orders',
      entityType: 'food_order',
      entityId: orderId,
      dedupeKey: `owner_new_food_order:${orderId}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyOwnerNewFoodOrder warning:', err.message);
  }
}

export async function notifyOwnerCancellation(booking) {
  if (!booking?.hotel_id) return;
  try {
    await notifyHotelStaff({
      hotelId: booking.hotel_id,
      title: 'Booking Cancelled',
      body: `Booking ${booking.booking_code || booking.id} by ${booking.customer_name || 'Guest'} was cancelled.`,
      type: 'owner_booking_cancelled',
      category: 'booking',
      channel: 'bookings',
      entityType: 'booking',
      entityId: booking.id,
      dedupeKey: `owner_booking_cancelled:${booking.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyOwnerCancellation warning:', err.message);
  }
}

export async function notifyOwnerPaymentUpdate({ hotelId, amount, bookingId = null, foodOrderId = null }) {
  if (!hotelId) return;
  try {
    const entityId = foodOrderId || bookingId;
    await notifyHotelStaff({
      hotelId,
      title: 'Payment Received',
      body: `₹${amount} payment confirmed for ${foodOrderId ? `food order ${foodOrderId}` : `booking ${bookingId}`}.`,
      type: 'owner_payment_received',
      category: 'payment',
      channel: 'payments',
      entityType: foodOrderId ? 'food_order' : 'booking',
      entityId,
      dedupeKey: `owner_payment:${entityId}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyOwnerPaymentUpdate warning:', err.message);
  }
}

export async function notifyOwnerSupportRequest(ticket) {
  if (!ticket?.hotel_id) return;
  try {
    await notifyHotelStaff({
      hotelId: ticket.hotel_id,
      title: 'New Guest Support Request',
      body: `${ticket.user_name || 'Guest'}: ${ticket.subject} (${ticket.ticket_code || ticket.id}).`,
      type: 'owner_support_request',
      category: 'support',
      channel: 'support',
      entityType: 'support_ticket',
      entityId: ticket.id,
      dedupeKey: `owner_support:${ticket.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyOwnerSupportRequest warning:', err.message);
  }
}

export async function notifyAdminNewHotel(hotel) {
  if (!hotel?.id) return;
  try {
    await notifyPlatformAdmins({
      roles: ['super_admin', 'admin'],
      title: 'New Hotel Registered',
      body: `${hotel.name} (${hotel.city || 'Bengal'}) submitted for verification.`,
      type: 'admin_new_hotel',
      category: 'admin',
      channel: 'default',
      entityType: 'hotel',
      entityId: hotel.id,
      hotelId: hotel.id,
      dedupeKey: `admin_new_hotel:${hotel.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyAdminNewHotel warning:', err.message);
  }
}

export async function notifyAdminNewOwner(ownerUser) {
  if (!ownerUser?.id) return;
  try {
    await notifyPlatformAdmins({
      roles: ['super_admin', 'admin'],
      title: 'New Hotel Owner Registered',
      body: `${ownerUser.name} (${ownerUser.email}) registered as a property owner.`,
      type: 'admin_new_owner',
      category: 'admin',
      channel: 'default',
      entityType: 'user',
      entityId: ownerUser.id,
      dedupeKey: `admin_new_owner:${ownerUser.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyAdminNewOwner warning:', err.message);
  }
}

export async function notifyAdminRefundRequest(refund) {
  if (!refund?.id) return;
  try {
    await notifyPlatformAdmins({
      roles: ['super_admin', 'admin', 'finance_admin'],
      title: 'New Refund Request',
      body: `Refund ${refund.id} for ₹${refund.refund_amount || refund.amount || 0} (Booking ${refund.booking_id}).`,
      type: 'admin_refund_request',
      category: 'refund',
      channel: 'payments',
      entityType: 'refund',
      entityId: refund.id,
      hotelId: refund.hotel_id || null,
      dedupeKey: `admin_refund:${refund.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyAdminRefundRequest warning:', err.message);
  }
}

export async function notifyAdminSupportTicket(ticket) {
  if (!ticket?.id) return;
  try {
    await notifyPlatformAdmins({
      roles: ['super_admin', 'admin', 'support_admin'],
      title: 'New Support Ticket',
      body: `[${ticket.category || 'Support'}] ${ticket.subject} (${ticket.ticket_code || ticket.id})`,
      type: 'admin_support_ticket',
      category: 'support',
      channel: 'support',
      entityType: 'support_ticket',
      entityId: ticket.id,
      hotelId: ticket.hotel_id || null,
      dedupeKey: `admin_support:${ticket.id}`,
    });
  } catch (err) {
    console.warn('[FCM] notifyAdminSupportTicket warning:', err.message);
  }
}
