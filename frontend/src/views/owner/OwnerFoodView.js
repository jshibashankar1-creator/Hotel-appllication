import { api } from '../../services/api.js';

const FOOD_CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Beverages', 'Biryani', 'Indian', 'Chinese', 'Continental'];
const ORDER_STATUSES = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Completed', 'Cancelled'];

export async function renderOwnerFoodView(container) {
  let activeHotel = null;
  let foodItems = [];
  let foodOrders = [];
  let activeSubTab = 'menu'; // 'menu' | 'orders'

  container.innerHTML = `
    <div class="card fade-in">
      <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <h2 class="card-title">Food & Dining Menu</h2>
          <p class="card-subtitle" id="food-subtitle">Manage dishes and incoming food orders for your property.</p>
        </div>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <button id="tab-food-menu" class="btn btn-primary">Menu Items</button>
          <button id="tab-food-orders" class="btn btn-secondary">Incoming Orders <span id="pending-orders-badge" style="margin-left: 4px; font-weight: 700;"></span></button>
          <button id="btn-add-food" class="btn btn-primary" style="display: flex; align-items: center; gap: 8px;">
            <i data-lucide="plus"></i> Add Food Item
          </button>
        </div>
      </div>
      <div class="card-body">
        <div id="food-loading" style="text-align: center; padding: 40px; color: #64748b;">
          <i data-lucide="loader-2" class="spin" style="width: 32px; height: 32px; margin-bottom: 12px;"></i>
          <p>Loading...</p>
        </div>
        <div id="food-error" class="alert alert-error" style="display: none; margin-bottom: 16px;"></div>
        <div id="food-table-wrap" style="display: none; overflow-x: auto;">
          <table class="data-table" style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr>
                <th>Dish</th>
                <th>Category</th>
                <th>Type</th>
                <th>Price</th>
                <th>Status</th>
                <th style="text-align: right;">Actions</th>
              </tr>
            </thead>
            <tbody id="food-table-body"></tbody>
          </table>
        </div>
        <div id="food-orders-wrap" style="display: none; overflow-x: auto;">
          <table class="data-table" style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Type / Room</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="food-orders-body"></tbody>
          </table>
        </div>
      </div>
    </div>
    <div id="food-modal-root"></div>
  `;

  if (window.lucide) window.lucide.createIcons();

  const loadingEl = container.querySelector('#food-loading');
  const errorEl = container.querySelector('#food-error');
  const tableWrap = container.querySelector('#food-table-wrap');
  const tableBody = container.querySelector('#food-table-body');
  const ordersWrap = container.querySelector('#food-orders-wrap');
  const ordersBody = container.querySelector('#food-orders-body');
  const tabMenuBtn = container.querySelector('#tab-food-menu');
  const tabOrdersBtn = container.querySelector('#tab-food-orders');
  const pendingBadge = container.querySelector('#pending-orders-badge');
  const subtitleEl = container.querySelector('#food-subtitle');
  const addBtn = container.querySelector('#btn-add-food');
  const modalRoot = container.querySelector('#food-modal-root');

  try {
    const hotelRes = await api.getOwnerHotels();
    if (hotelRes && hotelRes.hotels && hotelRes.hotels.length > 0) {
      activeHotel = hotelRes.hotels[0];
      subtitleEl.textContent = `Manage dishes and beverages for ${activeHotel.name}.`;
    }
  } catch (err) {
    console.warn('Could not fetch owner hotel:', err.message);
  }

  async function loadFood() {
    try {
      loadingEl.style.display = 'block';
      tableWrap.style.display = 'none';
      ordersWrap.style.display = 'none';
      errorEl.style.display = 'none';
      const [menuRes, ordersRes] = await Promise.all([
        api.getMyFoodItems(),
        api.getMyHotelFoodOrders().catch(() => ({ success: true, orders: [] })),
      ]);
      foodItems = menuRes?.data || [];
      foodOrders = ordersRes?.orders || [];
      const pendingCount = foodOrders.filter((o) => o.orderStatus === 'Pending').length;
      pendingBadge.textContent = pendingCount > 0 ? `(${pendingCount})` : '';
      if (activeSubTab === 'orders') {
        renderOrdersTable();
      } else {
        renderTable();
      }
    } catch (err) {
      errorEl.textContent = err.message || 'Failed to load food data.';
      errorEl.style.display = 'block';
    } finally {
      loadingEl.style.display = 'none';
    }
  }

  function renderOrdersTable() {
    tableWrap.style.display = 'none';
    ordersWrap.style.display = 'block';
    if (!foodOrders.length) {
      ordersBody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align: center; padding: 36px; color: #64748b;">
            No incoming food orders yet.
          </td>
        </tr>
      `;
      return;
    }

    ordersBody.innerHTML = foodOrders.map((order) => {
      const itemsText = (order.items || [])
        .map((it) => `${it.quantity}× ${it.name}`)
        .join(', ');
      const typeLabel = order.orderType === 'pickup'
        ? 'Pickup'
        : `Room Delivery${order.deliveryDetails?.roomNumber ? ` (Room ${order.deliveryDetails.roomNumber})` : ''}`;
      return `
        <tr>
          <td>
            <div style="font-weight: 700; color: #0f172a;">${order.orderId}</div>
            <div style="font-size: 11px; color: #64748b;">${order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN') : ''}</div>
          </td>
          <td>
            <div style="font-weight: 600;">${order.customerName || 'Guest'}</div>
            <div style="font-size: 12px; color: #64748b;">${order.customerPhone || ''}</div>
          </td>
          <td style="max-width: 240px; font-size: 13px;">${itemsText}</td>
          <td style="font-size: 12px;">${typeLabel}</td>
          <td style="font-weight: 700;">₹${order.totalAmount}</td>
          <td>
            <select class="form-input order-status-select" data-order-id="${order.orderId}" style="min-width: 130px;">
              ${ORDER_STATUSES.map((st) => `<option value="${st}" ${order.orderStatus === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </td>
        </tr>
      `;
    }).join('');

    ordersBody.querySelectorAll('.order-status-select').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const orderId = sel.dataset.orderId;
        const newStatus = sel.value;
        try {
          await api.updateFoodOrderStatus(orderId, newStatus);
          await loadFood();
        } catch (err) {
          alert(err.message || 'Failed to update order status');
          await loadFood();
        }
      });
    });
  }

  function renderTable() {
    ordersWrap.style.display = 'none';
    tableWrap.style.display = 'block';
    if (!foodItems.length) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align: center; padding: 36px; color: #64748b;">
            No food items found. Click "Add Food Item" to create your hotel menu.
          </td>
        </tr>
      `;
      return;
    }

    tableBody.innerHTML = foodItems.map((item) => {
      const id = item.id || item._id;
      return `
        <tr>
          <td>
            <div style="display: flex; align-items: center; gap: 10px;">
              ${item.image ? `<img src="${item.image}" alt="${item.name}" style="width: 44px; height: 44px; border-radius: 8px; object-fit: cover;" />` : ''}
              <div>
                <div style="font-weight: 600; color: #0f172a;">${item.name}</div>
                <div style="font-size: 12px; color: #64748b; max-width: 260px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.description || ''}</div>
              </div>
            </div>
          </td>
          <td>${item.category || 'Indian'}</td>
          <td>
            <span class="badge ${item.isVegetarian ? 'badge-success' : 'badge-danger'}">
              ${item.isVegetarian ? 'Veg' : 'Non-Veg'}
            </span>
          </td>
          <td style="font-weight: 700;">₹${item.price}</td>
          <td>
            <span class="badge ${item.isAvailable !== false ? 'badge-success' : 'badge-warning'}">
              ${item.isAvailable !== false ? 'Available' : 'Sold Out'}
            </span>
          </td>
          <td style="text-align: right;">
            <button class="btn btn-sm btn-secondary btn-edit-food" data-id="${id}" style="margin-right: 6px;">Edit</button>
            <button class="btn btn-sm btn-danger btn-delete-food" data-id="${id}">Delete</button>
          </td>
        </tr>
      `;
    }).join('');

    tableBody.querySelectorAll('.btn-edit-food').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = foodItems.find((f) => String(f.id || f._id) === btn.dataset.id);
        if (target) openFoodModal(target);
      });
    });

    tableBody.querySelectorAll('.btn-delete-food').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this food item from your hotel menu?')) return;
        try {
          await api.deleteFoodItem(btn.dataset.id);
          await loadFood();
        } catch (err) {
          alert(err.message || 'Failed to delete food item');
        }
      });
    });
  }

  function openFoodModal(existing = null) {
    const isEdit = Boolean(existing);
    modalRoot.innerHTML = `
      <div class="modal-backdrop" style="position: fixed; inset: 0; background: rgba(15,23,42,0.55); display: flex; align-items: center; justify-content: center; z-index: 9999; padding: 16px;">
        <div class="card" style="width: 100%; max-width: 520px; max-height: 90vh; overflow-y: auto;">
          <div class="card-header" style="display: flex; justify-content: space-between; align-items: center;">
            <h3 class="card-title">${isEdit ? 'Edit Food Item' : 'Add Food Item'}</h3>
            <button type="button" id="close-food-modal" class="btn btn-sm btn-secondary">✕</button>
          </div>
          <form id="food-form" class="card-body" style="display: grid; gap: 12px;">
            <div>
              <label class="form-label">Dish Name *</label>
              <input type="text" name="name" class="form-input" required value="${existing?.name || ''}" />
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
              <div>
                <label class="form-label">Category *</label>
                <select name="category" class="form-input">
                  ${FOOD_CATEGORIES.map((c) => `<option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="form-label">Price (INR) *</label>
                <input type="number" name="price" class="form-input" min="1" required value="${existing?.price ?? ''}" />
              </div>
            </div>
            <div>
              <label class="form-label">Image URL</label>
              <input type="url" name="image" class="form-input" placeholder="https://..." value="${existing?.image || ''}" />
            </div>
            <div>
              <label class="form-label">Description</label>
              <textarea name="description" class="form-input" rows="2">${existing?.description || ''}</textarea>
            </div>
            <div style="display: flex; gap: 20px; align-items: center;">
              <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
                <input type="checkbox" name="isVegetarian" ${existing?.isVegetarian !== false ? 'checked' : ''} />
                <span>Vegetarian</span>
              </label>
              <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
                <input type="checkbox" name="isAvailable" ${existing?.isAvailable !== false ? 'checked' : ''} />
                <span>Available</span>
              </label>
            </div>
            <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
              <button type="button" id="cancel-food-modal" class="btn btn-secondary">Cancel</button>
              <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Create Item'}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const closeModal = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#close-food-modal').addEventListener('click', closeModal);
    modalRoot.querySelector('#cancel-food-modal').addEventListener('click', closeModal);

    modalRoot.querySelector('#food-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        name: String(fd.get('name') || '').trim(),
        category: String(fd.get('category') || 'Indian'),
        price: Number(fd.get('price')),
        image: String(fd.get('image') || '').trim(),
        description: String(fd.get('description') || '').trim(),
        isVegetarian: fd.get('isVegetarian') === 'on',
        isAvailable: fd.get('isAvailable') === 'on',
        hotel_id: activeHotel?.id,
      };
      try {
        if (isEdit) {
          await api.updateFoodItem(existing.id || existing._id, payload);
        } else {
          await api.createFoodItem(payload);
        }
        closeModal();
        await loadFood();
      } catch (err) {
        alert(err.message || 'Failed to save food item');
      }
    });
  }

  tabMenuBtn.addEventListener('click', () => {
    activeSubTab = 'menu';
    tabMenuBtn.className = 'btn btn-primary';
    tabOrdersBtn.className = 'btn btn-secondary';
    addBtn.style.display = 'flex';
    renderTable();
  });

  tabOrdersBtn.addEventListener('click', () => {
    activeSubTab = 'orders';
    tabOrdersBtn.className = 'btn btn-primary';
    tabMenuBtn.className = 'btn btn-secondary';
    addBtn.style.display = 'none';
    renderOrdersTable();
  });

  addBtn.addEventListener('click', () => openFoodModal());
  await loadFood();
}
