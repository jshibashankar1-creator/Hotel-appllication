import mongoose from 'mongoose';
import {
  User,
  OwnerProfile,
  Hotel,
  Room,
  RoomAvailability,
  Booking,
  Payment,
  Refund,
  Review,
  SupportTicket,
  PlatformSettings,
  AuditLog,
  Banner,
} from '../models/index.js';
import FoodItem from '../models/FoodItem.js';
import FoodOrder from '../models/FoodOrder.js';

export function isMongoReady() {
  return mongoose.connection.readyState === 1;
}

function stripMongoInternal(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const copy = { ...doc };
  delete copy._id;
  delete copy.__v;
  return copy;
}

export async function persistModelUpsert(Model, filter, data) {
  if (!isMongoReady()) return null;
  const payload = stripMongoInternal(data);
  return Model.findOneAndUpdate(
    filter,
    { $set: payload },
    { upsert: true, returnDocument: 'after', runValidators: true }
  ).lean();
}

export async function persistModelDelete(Model, filter) {
  if (!isMongoReady()) return null;
  return Model.deleteOne(filter);
}

/**
 * Idempotently migrates local database.json records into MongoDB using $setOnInsert
 * so existing production MongoDB documents are NEVER overwritten or duplicated.
 */
export async function migrateLocalDataToMongo(localData = {}) {
  if (!isMongoReady()) {
    return { skipped: true, reason: 'MongoDB not connected' };
  }

  const results = {};

  const upsertMissing = async (key, Model, docs, getFilter, transform = (d) => d) => {
    let inserted = 0;
    let existing = 0;
    for (const raw of (Array.isArray(docs) ? docs : [])) {
      const clean = stripMongoInternal(transform(raw));
      const filter = getFilter(clean);
      if (!filter) continue;
      const res = await Model.updateOne(
        filter,
        { $setOnInsert: clean },
        { upsert: true }
      );
      if (res.upsertedCount > 0) inserted += 1;
      else existing += 1;
    }
    results[key] = { inserted, existing, totalLocal: (docs || []).length };
  };

  await upsertMissing('users', User, localData.users, (u) => ({ id: u.id }), (u) => ({
    ...u,
    email: String(u.email || '').trim().toLowerCase(),
  }));

  await upsertMissing('owner_profiles', OwnerProfile, localData.owner_profiles, (o) => ({ user_id: o.user_id }));
  await upsertMissing('hotels', Hotel, localData.hotels, (h) => ({ id: h.id }));
  await upsertMissing('rooms', Room, localData.rooms, (r) => ({ id: r.id }));
  await upsertMissing(
    'room_availability',
    RoomAvailability,
    localData.room_availability,
    (a) => ({ room_id: a.room_id, date: a.date }),
    (a) => ({ ...a, id: a.id || `AVL-${a.room_id}-${a.date}` })
  );
  await upsertMissing('bookings', Booking, localData.bookings, (b) => ({ id: b.id }));
  await upsertMissing('payments', Payment, localData.payments, (p) => ({ id: p.id }));
  await upsertMissing('refunds', Refund, localData.refunds, (r) => ({ id: r.id }));
  await upsertMissing('reviews', Review, localData.reviews, (r) => ({ id: r.id }));
  await upsertMissing('support_tickets', SupportTicket, localData.support_tickets, (t) => ({ id: t.id }));
  await upsertMissing('audit_logs', AuditLog, localData.audit_logs, (a) => ({ id: a.id }), (a) => ({
    ...a,
    created_at: a.created_at || a.timestamp || new Date(),
  }));
  await upsertMissing('food_items', FoodItem, localData.food_items, (f) => ({ id: f.id }));

  return results;
}

/**
 * Hydrates in-memory RelationalDatabase from MongoDB on server startup
 * so MongoDB is the permanent source of truth across restarts/redeploys.
 */
export async function hydrateDbFromMongo(dbInstance) {
  if (!isMongoReady() || !dbInstance?.data) return false;

  const [
    users,
    ownerProfiles,
    hotels,
    rooms,
    roomAvail,
    bookings,
    payments,
    refunds,
    reviews,
    tickets,
    auditLogs,
    foodItems,
    foodOrders,
    banners,
    platformSettings,
  ] = await Promise.all([
    User.find().lean(),
    OwnerProfile.find().lean(),
    Hotel.find().lean(),
    Room.find().lean(),
    RoomAvailability.find().lean(),
    Booking.find().sort({ created_at: -1 }).lean(),
    Payment.find().sort({ created_at: -1 }).lean(),
    Refund.find().sort({ requested_at: -1 }).lean(),
    Review.find().sort({ created_at: -1 }).lean(),
    SupportTicket.find().sort({ created_at: -1 }).lean(),
    AuditLog.find().sort({ created_at: -1 }).lean(),
    FoodItem.find().lean(),
    FoodOrder.find().sort({ createdAt: -1 }).lean(),
    Banner.find().lean(),
    PlatformSettings.findOne().lean(),
  ]);

  const mergeByKey = (mongoList, localList, getKey) => {
    const map = new Map();
    (localList || []).forEach((item) => {
      const k = getKey(item);
      if (k) map.set(String(k), item);
    });
    (mongoList || []).forEach((doc) => {
      const clean = stripMongoInternal(doc);
      const k = getKey(clean);
      if (k) map.set(String(k), clean);
    });
    return Array.from(map.values());
  };

  dbInstance.data.users = mergeByKey(users, dbInstance.data.users, (u) => u.id);
  dbInstance.data.owner_profiles = mergeByKey(ownerProfiles, dbInstance.data.owner_profiles, (o) => o.user_id);
  dbInstance.data.hotels = mergeByKey(hotels, dbInstance.data.hotels, (h) => h.id);
  dbInstance.data.rooms = mergeByKey(rooms, dbInstance.data.rooms, (r) => r.id);
  dbInstance.data.room_availability = mergeByKey(
    roomAvail,
    dbInstance.data.room_availability,
    (a) => `${a.room_id}::${a.date}`
  );
  dbInstance.data.bookings = mergeByKey(bookings, dbInstance.data.bookings, (b) => b.id);
  dbInstance.data.payments = mergeByKey(payments, dbInstance.data.payments, (p) => p.id);
  dbInstance.data.refunds = mergeByKey(refunds, dbInstance.data.refunds, (r) => r.id);
  dbInstance.data.reviews = mergeByKey(reviews, dbInstance.data.reviews, (r) => r.id);
  dbInstance.data.support_tickets = mergeByKey(tickets, dbInstance.data.support_tickets, (t) => t.id);
  dbInstance.data.audit_logs = mergeByKey(auditLogs, dbInstance.data.audit_logs, (a) => a.id);
  dbInstance.data.food_items = mergeByKey(foodItems, dbInstance.data.food_items, (f) => f.id);
  dbInstance.data.food_orders = mergeByKey(foodOrders, dbInstance.data.food_orders, (o) => o.orderId);

  const hotelBanners = [];
  const foodBanners = [];
  (banners || []).forEach((b) => {
    const clean = stripMongoInternal(b);
    if (clean.banner_type === 'food') {
      foodBanners.push({
        id: clean.id,
        scope: clean.scope || (clean.hotel_id ? 'hotel' : 'global'),
        hotelId: clean.hotel_id || null,
        title: clean.title || '',
        subtitle: clean.subtitle || '',
        image: clean.image_url || '',
        imagePublicId: clean.image_public_id || null,
        offerText: clean.offer_text || '',
        ctaLabel: clean.cta_label || '',
        displayOrder: Number(clean.sort_order) || 0,
        isActive: clean.is_active !== false,
        isPublished: clean.is_published !== false,
        discountEnabled: Boolean(clean.discount_enabled),
        discountPercentage: Number(clean.discount_percentage) || 0,
        eligibleFoodIds: Array.isArray(clean.eligible_food_ids) ? clean.eligible_food_ids : [],
        offerValidFrom: clean.offer_valid_from || null,
        offerValidUntil: clean.offer_valid_until || null,
        createdAt: clean.created_at,
        updatedAt: clean.updated_at,
      });
    } else {
      hotelBanners.push(clean);
    }
  });
  dbInstance.data.banners = mergeByKey(hotelBanners, dbInstance.data.banners, (b) => b.id);
  dbInstance.data.food_banners = mergeByKey(foodBanners, dbInstance.data.food_banners, (b) => b.id);

  if (platformSettings) {
    dbInstance.data.platform_settings = {
      ...dbInstance.data.platform_settings,
      ...stripMongoInternal(platformSettings),
    };
  }

  dbInstance.save();
  return true;
}

export {
  User,
  OwnerProfile,
  Hotel,
  Room,
  RoomAvailability,
  Booking,
  Payment,
  Refund,
  Review,
  SupportTicket,
  PlatformSettings,
  AuditLog,
  Banner,
  FoodItem,
  FoodOrder,
};
