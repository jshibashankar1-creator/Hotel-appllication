import express from 'express';
import FoodItem from '../models/FoodItem.js';
import FoodOrder from '../models/FoodOrder.js';
import { Hotel } from '../models/Hotel.js';
import { db } from '../db/database.js';
import { isMongoConnected } from '../db/mongo.js';
import { protect, restrictTo } from '../middleware/auth.js';

const router = express.Router();

function enrichRelationalFoodItem(item) {
  const hotelId = item.hotel_id || (typeof item.hotel === 'string' ? item.hotel : item.hotel?.id);
  const hotel = hotelId ? db.getHotelById(hotelId) : null;
  return {
    ...item,
    _id: item._id || item.id,
    id: item.id || item._id,
    hotel_id: hotelId || null,
    hotelName: hotel ? hotel.name : (item.hotelName || 'Partner Hotel'),
    hotel: hotel
      ? {
          id: hotel.id,
          _id: hotel._id || hotel.id,
          name: hotel.name,
          city: hotel.city,
          address: hotel.address,
          rating: hotel.rating,
          reviews_count: hotel.reviews_count,
          cover_image: hotel.cover_image,
        }
      : item.hotel || null,
  };
}

function enrichMongoFoodItem(doc) {
  const item = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const hotelObj = item.hotel && typeof item.hotel === 'object' ? item.hotel : null;
  const fallbackHotel = !hotelObj && item.hotel_id ? db.getHotelById(item.hotel_id) : null;
  const resolvedHotel = hotelObj || fallbackHotel;
  return {
    ...item,
    id: item.id || String(item._id),
    hotel_id: item.hotel_id || resolvedHotel?.id || (resolvedHotel?._id ? String(resolvedHotel._id) : null),
    hotelName: resolvedHotel?.name || item.hotelName || 'Partner Hotel',
    hotel: resolvedHotel || item.hotel || null,
  };
}

function filterFoodItems(items, { search, category, hotelId }) {
  let result = items;

  if (hotelId) {
    const targetId = String(hotelId).toLowerCase();
    result = result.filter((item) => {
      const hId = item.hotel_id || item.hotel?.id || item.hotel?._id || item.hotel;
      return hId && String(hId).toLowerCase() === targetId;
    });
  }

  if (category && String(category).toLowerCase() !== 'all') {
    const cat = String(category).trim().toLowerCase();
    result = result.filter((item) => {
      const itemCat = (item.category || '').toLowerCase();
      const itemCuisine = (item.cuisine || '').toLowerCase();
      return itemCat === cat || itemCuisine === cat || itemCat.includes(cat) || itemCuisine.includes(cat);
    });
  }

  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    result = result.filter((item) => {
      const name = (item.name || '').toLowerCase();
      const hotelName = (item.hotelName || item.hotel?.name || '').toLowerCase();
      const cuisine = (item.cuisine || '').toLowerCase();
      const itemCategory = (item.category || '').toLowerCase();
      const description = (item.description || '').toLowerCase();
      return (
        name.includes(q) ||
        hotelName.includes(q) ||
        cuisine.includes(q) ||
        itemCategory.includes(q) ||
        description.includes(q)
      );
    });
  }

  return result;
}

async function loadAllAvailableFoodItems(includeUnavailable = false) {
  if (isMongoConnected()) {
    try {
      const query = includeUnavailable ? {} : { isAvailable: true };
      const mongoItems = await FoodItem.find(query)
        .populate('hotel', 'id name city address rating reviews_count cover_image')
        .sort('displayOrder');
      if (mongoItems.length > 0) {
        return mongoItems.map(enrichMongoFoodItem);
      }
    } catch (err) {
      console.warn('[Food Routes] MongoDB query fallback to relational DB:', err.message);
    }
  }

  const relationalItems = db
    .getFoodItems()
    .filter((item) => includeUnavailable || item.isAvailable !== false)
    .sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0));

  return relationalItems.map(enrichRelationalFoodItem);
}

// Get all food items across all hotels (Public)
router.get('/', async (req, res) => {
  try {
    const { search, category, hotelId, includeUnavailable } = req.query;
    const allItems = await loadAllAvailableFoodItems(includeUnavailable === 'true');
    const filtered = filterFoodItems(allItems, { search, category, hotelId });
    res.status(200).json({ success: true, count: filtered.length, data: filtered });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get food items for a specific hotel (Public)
router.get('/hotel/:hotelId', async (req, res) => {
  try {
    const { search, category, includeUnavailable } = req.query;
    const allItems = await loadAllAvailableFoodItems(includeUnavailable === 'true');
    const filtered = filterFoodItems(allItems, {
      search,
      category,
      hotelId: req.params.hotelId,
    });
    res.status(200).json({ success: true, count: filtered.length, data: filtered });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Helper: resolve hotels owned/managed by authenticated hotel_admin or owner
function getAuthorizedHotelsForUser(user) {
  const allHotels = db.getHotels();
  return allHotels.filter(
    (h) =>
      h.owner_id === user.id ||
      h.hotel_admin_id === user.id ||
      (user.hotel_id && h.id === user.hotel_id)
  );
}

const VALID_ORDER_STATUSES = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Completed', 'Cancelled'];

async function resolveAuthoritativeFoodItem(foodId) {
  const rel = db.getFoodItemById(foodId);
  if (rel) return enrichRelationalFoodItem(rel);

  if (isMongoConnected()) {
    try {
      const doc = await FoodItem.findById(foodId).populate('hotel', 'id name city address');
      if (doc) return enrichMongoFoodItem(doc);
    } catch (_) {}
  }
  return null;
}

// POST /api/food/orders (Authenticated Customer Place Food Order)
router.post('/orders', protect, async (req, res) => {
  try {
    const {
      hotelId: requestedHotelId,
      items,
      customerName,
      customerPhone,
      orderType = 'room_delivery',
      deliveryDetails = {},
      idempotencyKey = null,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one food item is required.' });
    }

    const cleanName = String(customerName || req.user.name || '').trim();
    const cleanPhone = String(customerPhone || req.user.phone || '').trim();
    if (!cleanName || !cleanPhone) {
      return res.status(400).json({ success: false, message: 'Customer name and mobile number are required.' });
    }

    if (!['room_delivery', 'pickup'].includes(orderType)) {
      return res.status(400).json({ success: false, message: 'Invalid order type. Must be room_delivery or pickup.' });
    }

    // Prevent duplicate orders on double-tap via idempotencyKey
    if (idempotencyKey) {
      const existingLocal = db.findFoodOrderByIdempotencyKey(req.user.id, idempotencyKey);
      if (existingLocal) {
        return res.status(200).json({ success: true, duplicate: true, order: existingLocal });
      }
      if (isMongoConnected()) {
        const existingMongo = await FoodOrder.findOne({ customerId: String(req.user.id), idempotencyKey }).lean();
        if (existingMongo) {
          return res.status(200).json({ success: true, duplicate: true, order: existingMongo });
        }
      }
    }

    // Validate each item against database price and availability
    const validatedItems = [];
    let resolvedHotelId = requestedHotelId ? String(requestedHotelId) : null;
    let resolvedHotelName = null;
    let subtotal = 0;

    for (const entry of items) {
      const foodId = String(entry.foodId || entry.id || entry._id || '');
      const quantity = Math.floor(Number(entry.quantity) || 0);

      if (!foodId || quantity < 1) {
        return res.status(400).json({ success: false, message: 'Each item must have a valid foodId and quantity >= 1.' });
      }

      const dbItem = await resolveAuthoritativeFoodItem(foodId);
      if (!dbItem) {
        return res.status(404).json({ success: false, message: `Food item "${foodId}" was not found.` });
      }

      if (dbItem.isAvailable === false) {
        return res.status(400).json({ success: false, message: `"${dbItem.name}" is currently sold out / unavailable.` });
      }

      const itemHotelId = String(dbItem.hotel_id || dbItem.hotel?.id || dbItem.hotel?._id || '');
      if (!itemHotelId) {
        return res.status(400).json({ success: false, message: `"${dbItem.name}" is missing a hotel association.` });
      }

      if (!resolvedHotelId) {
        resolvedHotelId = itemHotelId;
      } else if (resolvedHotelId !== itemHotelId) {
        return res.status(400).json({
          success: false,
          message: 'All food items in a single order must belong to the same hotel.',
        });
      }

      if (!resolvedHotelName) {
        const hotelObj = db.getHotelById(resolvedHotelId);
        resolvedHotelName = hotelObj?.name || dbItem.hotelName || dbItem.hotel?.name || 'Partner Hotel';
      }

      const unitPrice = Number(dbItem.price);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        return res.status(400).json({ success: false, message: `Invalid price configured for "${dbItem.name}".` });
      }

      const lineSubtotal = unitPrice * quantity;
      subtotal += lineSubtotal;

      validatedItems.push({
        foodId: String(dbItem.id || dbItem._id),
        name: dbItem.name,
        price: unitPrice,
        quantity,
        subtotal: lineSubtotal,
        isVegetarian: typeof dbItem.isVegetarian === 'boolean' ? dbItem.isVegetarian : true,
        image: dbItem.image || dbItem.image_url || '',
      });
    }

    const totalAmount = subtotal;
    const orderId = `FD-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const orderPayload = {
      orderId,
      customerId: String(req.user.id),
      customerName: cleanName,
      customerPhone: cleanPhone,
      hotelId: resolvedHotelId,
      hotelName: resolvedHotelName || 'Partner Hotel',
      items: validatedItems,
      subtotal,
      taxes: 0,
      totalAmount,
      orderStatus: 'Pending',
      orderType,
      deliveryDetails: {
        roomNumber: String(deliveryDetails?.roomNumber || '').trim(),
        notes: String(deliveryDetails?.notes || '').trim(),
      },
      idempotencyKey: idempotencyKey || null,
    };

    const savedLocal = db.createFoodOrder(orderPayload);

    if (isMongoConnected()) {
      try {
        await FoodOrder.create(orderPayload);
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB save warning:', mongoErr.message);
      }
    }

    res.status(201).json({ success: true, order: savedLocal });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/food/orders/my (Authenticated Customer Order History)
router.get('/orders/my', protect, async (req, res) => {
  try {
    const localOrders = db.getFoodOrdersByCustomer(req.user.id);
    let orders = localOrders;

    if (isMongoConnected()) {
      try {
        const mongoOrders = await FoodOrder.find({ customerId: String(req.user.id) })
          .sort({ createdAt: -1 })
          .lean();
        if (mongoOrders.length > 0) {
          const seen = new Set(localOrders.map((o) => o.orderId));
          const merged = [...localOrders];
          for (const mo of mongoOrders) {
            if (!seen.has(mo.orderId)) merged.push(mo);
          }
          orders = merged.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        }
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB read warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, count: orders.length, orders });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Admin Routes for their own hotel
router.use(protect);
router.use(restrictTo('hotel_admin', 'owner'));

// GET /api/food/admin/orders (Incoming Food Orders for Hotel Admin's Hotel)
router.get('/admin/orders', async (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }
    const hotelIds = new Set(hotels.map((h) => String(h.id)));
    const orders = db
      .getFoodOrders()
      .filter((o) => hotelIds.has(String(o.hotelId)))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    res.status(200).json({ success: true, count: orders.length, orders });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PATCH / PUT /api/food/admin/orders/:orderId/status
async function handleUpdateOrderStatus(req, res) {
  try {
    const status = req.body.orderStatus || req.body.status;
    if (!VALID_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid order status. Allowed: ${VALID_ORDER_STATUSES.join(', ')}`,
      });
    }

    const existing = db.getFoodOrderById(req.params.orderId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Food order not found' });
    }

    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.some((h) => String(h.id) === String(existing.hotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this food order' });
    }

    const updated = db.updateFoodOrderStatus(req.params.orderId, status);

    if (isMongoConnected()) {
      try {
        await FoodOrder.findOneAndUpdate(
          { orderId: existing.orderId },
          { $set: { orderStatus: status } }
        );
      } catch (mongoErr) {
        console.warn('[Food Orders] MongoDB status update warning:', mongoErr.message);
      }
    }

    res.status(200).json({ success: true, order: updated });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
}

router.patch('/admin/orders/:orderId/status', handleUpdateOrderStatus);
router.put('/admin/orders/:orderId/status', handleUpdateOrderStatus);

// Get all food items for the admin's hotel
router.get('/admin/my-food', async (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }
    const hotelIds = new Set(hotels.map((h) => h.id));
    const foodItems = db
      .getFoodItems()
      .filter((item) => hotelIds.has(item.hotel_id || item.hotel))
      .sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0))
      .map(enrichRelationalFoodItem);

    res.status(200).json({ success: true, count: foodItems.length, data: foodItems });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Add food item
router.post('/admin', async (req, res) => {
  try {
    const hotels = getAuthorizedHotelsForUser(req.user);
    if (!hotels.length) {
      return res.status(404).json({ success: false, message: 'No hotel found for this admin' });
    }

    const hotelId = req.body.hotel_id || req.body.hotel || hotels[0].id;
    if (!hotels.some((h) => h.id === String(hotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized for this hotel' });
    }

    if (!req.body.name || req.body.price === undefined || req.body.price === null || req.body.price === '') {
      return res.status(400).json({ success: false, message: 'Food name and price are required' });
    }

    const newFood = db.createFoodItem({
      ...req.body,
      hotel_id: hotelId,
    });

    res.status(201).json({ success: true, data: enrichRelationalFoodItem(newFood) });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Update food item
router.put('/admin/:id', async (req, res) => {
  try {
    const foodItem = db.getFoodItemById(req.params.id);
    if (!foodItem) {
      return res.status(404).json({ success: false, message: 'Food item not found' });
    }

    const hotels = getAuthorizedHotelsForUser(req.user);
    const itemHotelId = foodItem.hotel_id || foodItem.hotel;
    if (!hotels.some((h) => h.id === String(itemHotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this food item' });
    }

    const { hotel_id: _ignoreHotelId, hotel: _ignoreHotel, ...safeUpdates } = req.body;
    const updated = db.updateFoodItem(req.params.id, safeUpdates);
    res.status(200).json({ success: true, data: enrichRelationalFoodItem(updated) });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Delete food item
router.delete('/admin/:id', async (req, res) => {
  try {
    const foodItem = db.getFoodItemById(req.params.id);
    if (!foodItem) {
      return res.status(404).json({ success: false, message: 'Food item not found' });
    }

    const hotels = getAuthorizedHotelsForUser(req.user);
    const itemHotelId = foodItem.hotel_id || foodItem.hotel;
    if (!hotels.some((h) => h.id === String(itemHotelId))) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this food item' });
    }

    db.deleteFoodItem(req.params.id);
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

export default router;
