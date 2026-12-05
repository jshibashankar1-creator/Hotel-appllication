import { api } from '../../services/api.js';

const FOOD_CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Beverages', 'Biryani', 'Indian', 'Chinese', 'Continental'];
const ORDER_STATUSES = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Completed', 'Cancelled'];

export async function renderOwnerFoodView(container) {
  let activeHotel = null;
  let foodItems = [];
  let foodOrders = [];
  let foodBanners = [];
  let activeSubTab = 'menu'; // 'menu' | 'orders' | 'banners'

  container.innerHTML = `
    <div class="card fade-in">
      <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <h2 class="card-title">Food & Dining Menu</h2>
          <p class="card-subtitle" id="food-subtitle">Manage dishes and incoming food orders for your property.</p>
        </div>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <label style="display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: #334155; background: #f8fafc; padding: 6px 10px; border-radius: 8px; border: 1px solid #e2e8f0; cursor: pointer;">
            <input type="checkbox" id="toggle-room-billing" checked />
            <span>Allow Room Bill</span>
          </label>
          <button id="tab-food-menu" class="btn btn-primary">Menu Items</button>
          <button id="tab-food-orders" class="btn btn-secondary">Incoming Orders <span id="pending-orders-badge" style="margin-left: 4px; font-weight: 700;"></span></button>
          <button id="tab-food-banners" class="btn btn-secondary">Food Banners</button>
          <button id="btn-add-food" class="btn btn-primary" style="display: flex; align-items: center; gap: 8px;">
            <i data-lucide="plus"></i> Add Food Item
          </button>
          <button id="btn-add-food-banner" class="btn btn-primary" style="display: none; align-items: center; gap: 8px;">
            <i data-lucide="plus"></i> Add Food Banner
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
                <th>Payment</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="food-orders-body"></tbody>
          </table>
        </div>
        <div id="food-banners-wrap" style="display: none;">
          <div id="food-banners-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 16px;"></div>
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
  const bannersWrap = container.querySelector('#food-banners-wrap');
  const bannersGrid = container.querySelector('#food-banners-grid');
  const tabMenuBtn = container.querySelector('#tab-food-menu');
  const tabOrdersBtn = container.querySelector('#tab-food-orders');
  const tabBannersBtn = container.querySelector('#tab-food-banners');
  const pendingBadge = container.querySelector('#pending-orders-badge');
  const roomBillingToggle = container.querySelector('#toggle-room-billing');
  const subtitleEl = container.querySelector('#food-subtitle');
  const addBtn = container.querySelector('#btn-add-food');
  const addBannerBtn = container.querySelector('#btn-add-food-banner');
  const modalRoot = container.querySelector('#food-modal-root');

  try {
    const [hotelRes, billingRes] = await Promise.all([
      api.getOwnerHotels(),
      api.getRoomBillingSetting().catch(() => null),
    ]);
    if (hotelRes && hotelRes.hotels && hotelRes.hotels.length > 0) {
      activeHotel = hotelRes.hotels[0];
      subtitleEl.textContent = `Manage dishes and beverages for ${activeHotel.name}.`;
    }
    if (billingRes && typeof billingRes.room_billing_enabled === 'boolean') {
      roomBillingToggle.checked = billingRes.room_billing_enabled;
    }
  } catch (err) {
    console.warn('Could not fetch owner hotel:', err.message);
  }

  roomBillingToggle.addEventListener('change', async () => {
    try {
      await api.updateRoomBillingSetting(roomBillingToggle.checked, activeHotel?.id);
    } catch (err) {
      alert(err.message || 'Failed to update Room Bill setting');
      roomBillingToggle.checked = !roomBillingToggle.checked;
    }
  });

  async function loadFood() {
    try {
      loadingEl.style.display = 'block';
      tableWrap.style.display = 'none';
      ordersWrap.style.display = 'none';
      bannersWrap.style.display = 'none';
      errorEl.style.display = 'none';
      const [menuRes, ordersRes, bannersRes] = await Promise.all([
        api.getMyFoodItems(),
        api.getMyHotelFoodOrders().catch(() => ({ success: true, orders: [] })),
        api.getMyFoodBanners().catch(() => ({ success: true, banners: [] })),
      ]);
      foodItems = menuRes?.data || [];
      foodOrders = ordersRes?.orders || [];
      foodBanners = bannersRes?.banners || [];
      const pendingCount = foodOrders.filter((o) => o.orderStatus === 'Pending').length;
      pendingBadge.textContent = pendingCount > 0 ? `(${pendingCount})` : '';
      if (activeSubTab === 'orders') {
        renderOrdersTable();
      } else if (activeSubTab === 'banners') {
        renderBannersGrid();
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
    bannersWrap.style.display = 'none';
    ordersWrap.style.display = 'block';
    if (!foodOrders.length) {
      ordersBody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align: center; padding: 36px; color: #64748b;">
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
      const roomLabel = order.roomNumber || order.deliveryDetails?.roomNumber || '';
      const typeLabel = order.orderType === 'pickup'
        ? 'Pickup'
        : `Room Delivery${roomLabel ? ` (${roomLabel})` : ''}`;
      const isRoomBill = order.paymentMethod === 'ROOM_BILL';
      const pStatus = order.paymentStatus || 'Pending';
      const badgeClass = pStatus === 'Paid' || pStatus === 'AddedToRoomBill'
        ? 'badge-success'
        : (pStatus === 'Failed' ? 'badge-danger' : 'badge-warning');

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
          <td style="max-width: 220px; font-size: 13px;">${itemsText}</td>
          <td style="font-size: 12px;">
            <div>${typeLabel}</div>
            ${isRoomBill && order.bookingCode ? `<div style="color: #007A8C; font-weight: 600;">Stay: ${order.bookingCode}</div>` : ''}
          </td>
          <td>
            <div style="font-size: 12px; font-weight: 700;">${isRoomBill ? 'Room Bill' : 'Razorpay'}</div>
            <span class="badge ${badgeClass}">${pStatus}</span>
          </td>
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
    bannersWrap.style.display = 'none';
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

  function renderBannersGrid() {
    tableWrap.style.display = 'none';
    ordersWrap.style.display = 'none';
    bannersWrap.style.display = 'block';

    if (!foodBanners.length) {
      bannersGrid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 36px; color: #64748b; border: 1px dashed #cbd5e1; border-radius: 12px;">
          No food promotional banners yet. Click "Add Food Banner" to publish one for your Food Details screen.
        </div>
      `;
      return;
    }

    bannersGrid.innerHTML = foodBanners.map((b) => `
      <div style="border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; background: #fff; display: flex; flex-direction: column;">
        <div style="position: relative; height: 140px; background: #f1f5f9;">
          <img src="${b.image}" alt="${b.title || 'Food Banner'}" style="width: 100%; height: 100%; object-fit: cover;" />
          ${b.offerText ? `<span style="position: absolute; top: 10px; left: 10px; background: #FF6A00; color: #fff; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px;">${b.offerText}</span>` : ''}
          <span class="badge ${b.isActive !== false ? 'badge-success' : 'badge-warning'}" style="position: absolute; top: 10px; right: 10px;">
            ${b.isActive !== false ? 'Active' : 'Disabled'}
          </span>
        </div>
        <div style="padding: 12px; flex: 1; display: flex; flex-direction: column; gap: 6px;">
          <div style="font-weight: 700; color: #0f172a;">${b.title || 'Untitled Banner'}</div>
          ${b.subtitle ? `<div style="font-size: 12px; color: #64748b;">${b.subtitle}</div>` : ''}
          <div style="font-size: 11px; color: #64748b; margin-top: auto;">
            Order: ${b.displayOrder ?? 0}${b.ctaLabel ? ` · CTA: "${b.ctaLabel}"` : ''}
          </div>
          <div style="display: flex; gap: 6px; margin-top: 8px;">
            <button class="btn btn-sm btn-secondary btn-edit-food-banner" data-id="${b.id}" style="flex: 1;">Edit</button>
            <button class="btn btn-sm btn-secondary btn-toggle-food-banner" data-id="${b.id}">${b.isActive !== false ? 'Disable' : 'Enable'}</button>
            <button class="btn btn-sm btn-danger btn-delete-food-banner" data-id="${b.id}">Delete</button>
          </div>
        </div>
      </div>
    `).join('');

    bannersGrid.querySelectorAll('.btn-edit-food-banner').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = foodBanners.find((x) => x.id === btn.dataset.id);
        if (target) openFoodBannerModal(target);
      });
    });

    bannersGrid.querySelectorAll('.btn-toggle-food-banner').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = foodBanners.find((x) => x.id === btn.dataset.id);
        if (!target) return;
        try {
          await api.updateFoodBanner(target.id, { isActive: target.isActive === false });
          await loadFood();
        } catch (err) {
          alert(err.message || 'Failed to update banner');
        }
      });
    });

    bannersGrid.querySelectorAll('.btn-delete-food-banner').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this food banner?')) return;
        try {
          await api.deleteFoodBanner(btn.dataset.id);
          await loadFood();
        } catch (err) {
          alert(err.message || 'Failed to delete banner');
        }
      });
    });
  }

  function openFoodBannerModal(existing = null) {
    const isEdit = Boolean(existing);
    let currentImageUrl = existing?.image || '';
    let currentPublicId = existing?.imagePublicId || null;
    let isUploading = false;

    modalRoot.innerHTML = `
      <div class="modal-backdrop" style="position: fixed; inset: 0; background: rgba(15,23,42,0.55); display: flex; align-items: center; justify-content: center; z-index: 9999; padding: 16px;">
        <div class="card" style="width: 100%; max-width: 560px; max-height: 92vh; overflow-y: auto;">
          <div class="card-header" style="display: flex; justify-content: space-between; align-items: center;">
            <h3 class="card-title">${isEdit ? 'Edit Food Banner' : 'Add Food Banner'}</h3>
            <button type="button" id="close-fb-modal" class="btn btn-sm btn-secondary">✕</button>
          </div>
          <form id="fb-form" class="card-body" style="display: grid; gap: 12px;">
            <div>
              <label class="form-label">Banner Image (Cloudinary Upload or URL) *</label>
              <div style="display: flex; gap: 8px; align-items: center;">
                <input type="url" name="image" id="fb-image-input" class="form-input" placeholder="https://..." value="${currentImageUrl}" style="flex: 1;" />
                <label class="btn btn-secondary" style="cursor: pointer; margin: 0;">
                  Upload
                  <input type="file" id="fb-file-input" accept="image/png,image/jpeg,image/webp" style="display: none;" />
                </label>
              </div>
              <div id="fb-upload-status" style="font-size: 12px; color: #64748b; margin-top: 4px;"></div>
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
              <div>
                <label class="form-label">Title</label>
                <input type="text" name="title" id="fb-title-input" class="form-input" placeholder="Weekend Biryani Feast" value="${existing?.title || ''}" />
              </div>
              <div>
                <label class="form-label">Offer Badge (Optional)</label>
                <input type="text" name="offerText" id="fb-offer-input" class="form-input" placeholder="10% OFF" value="${existing?.offerText || ''}" />
              </div>
            </div>

            <div>
              <label class="form-label">Subtitle / Description</label>
              <input type="text" name="subtitle" id="fb-subtitle-input" class="form-input" placeholder="Freshly prepared chef specials" value="${existing?.subtitle || ''}" />
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
              <div>
                <label class="form-label">CTA Label (Optional)</label>
                <input type="text" name="ctaLabel" id="fb-cta-input" class="form-input" placeholder="Order Now" value="${existing?.ctaLabel || ''}" />
              </div>
              <div>
                <label class="form-label">Display Order</label>
                <input type="number" name="displayOrder" class="form-input" value="${existing?.displayOrder ?? 0}" />
              </div>
            </div>

            <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
              <input type="checkbox" name="isActive" ${existing?.isActive !== false ? 'checked' : ''} />
              <span>Active (Published in Food Details)</span>
            </label>

            <div>
              <label class="form-label">Live Preview</label>
              <div id="fb-preview-card" style="position: relative; height: 130px; border-radius: 14px; overflow: hidden; background: #0f172a; border: 1px solid #e2e8f0;">
                <img id="fb-preview-img" src="${currentImageUrl}" style="width: 100%; height: 100%; object-fit: cover; display: ${currentImageUrl ? 'block' : 'none'};" />
                <div style="position: absolute; inset: 0; background: linear-gradient(90deg, rgba(15,23,42,0.78) 0%, rgba(15,23,42,0.2) 100%); padding: 14px; display: flex; flex-direction: column; justify-content: space-between;">
                  <span id="fb-preview-offer" style="align-self: flex-start; background: #FF6A00; color: #fff; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; display: ${existing?.offerText ? 'inline-block' : 'none'};">${existing?.offerText || ''}</span>
                  <div>
                    <div id="fb-preview-title" style="color: #fff; font-weight: 800; font-size: 16px;">${existing?.title || 'Banner Title'}</div>
                    <div id="fb-preview-sub" style="color: #e2e8f0; font-size: 12px;">${existing?.subtitle || ''}</div>
                  </div>
                </div>
              </div>
            </div>

            <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px;">
              <button type="button" id="cancel-fb-modal" class="btn btn-secondary">Cancel</button>
              <button type="submit" class="btn btn-primary">${isEdit ? 'Save Banner' : 'Publish Banner'}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const closeModal = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#close-fb-modal').addEventListener('click', closeModal);
    modalRoot.querySelector('#cancel-fb-modal').addEventListener('click', closeModal);

    const imgInput = modalRoot.querySelector('#fb-image-input');
    const previewImg = modalRoot.querySelector('#fb-preview-img');
    const uploadStatus = modalRoot.querySelector('#fb-upload-status');
    const titleInput = modalRoot.querySelector('#fb-title-input');
    const subInput = modalRoot.querySelector('#fb-subtitle-input');
    const offerInput = modalRoot.querySelector('#fb-offer-input');

    const syncPreview = () => {
      const url = imgInput.value.trim();
      previewImg.src = url;
      previewImg.style.display = url ? 'block' : 'none';
      modalRoot.querySelector('#fb-preview-title').textContent = titleInput.value.trim() || 'Banner Title';
      modalRoot.querySelector('#fb-preview-sub').textContent = subInput.value.trim();
      const offerEl = modalRoot.querySelector('#fb-preview-offer');
      offerEl.textContent = offerInput.value.trim();
      offerEl.style.display = offerInput.value.trim() ? 'inline-block' : 'none';
    };

    [imgInput, titleInput, subInput, offerInput].forEach((el) => el.addEventListener('input', syncPreview));

    modalRoot.querySelector('#fb-file-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        isUploading = true;
        uploadStatus.textContent = 'Uploading to Cloudinary...';
        const res = await api.uploadBannerImage(file, activeHotel?.id || null, (pct) => {
          uploadStatus.textContent = `Uploading... ${pct}%`;
        });
        currentImageUrl = res.secure_url;
        currentPublicId = res.public_id || null;
        imgInput.value = currentImageUrl;
        syncPreview();
        uploadStatus.textContent = 'Uploaded to Cloudinary.';
      } catch (err) {
        uploadStatus.textContent = err.message || 'Upload failed.';
      } finally {
        isUploading = false;
      }
    });

    modalRoot.querySelector('#fb-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isUploading) return;
      const fd = new FormData(e.target);
      const image = String(fd.get('image') || '').trim();
      if (!image) {
        alert('Banner image is required.');
        return;
      }
      const payload = {
        hotelId: activeHotel?.id,
        title: String(fd.get('title') || '').trim(),
        subtitle: String(fd.get('subtitle') || '').trim(),
        offerText: String(fd.get('offerText') || '').trim(),
        ctaLabel: String(fd.get('ctaLabel') || '').trim(),
        displayOrder: Number(fd.get('displayOrder')) || 0,
        isActive: fd.get('isActive') === 'on',
        image,
        imagePublicId: currentPublicId,
      };
      try {
        if (isEdit) {
          await api.updateFoodBanner(existing.id, payload);
        } else {
          await api.createFoodBanner(payload);
        }
        closeModal();
        await loadFood();
      } catch (err) {
        alert(err.message || 'Failed to save food banner');
      }
    });
  }

  tabMenuBtn.addEventListener('click', () => {
    activeSubTab = 'menu';
    tabMenuBtn.className = 'btn btn-primary';
    tabOrdersBtn.className = 'btn btn-secondary';
    tabBannersBtn.className = 'btn btn-secondary';
    addBtn.style.display = 'flex';
    addBannerBtn.style.display = 'none';
    renderTable();
  });

  tabOrdersBtn.addEventListener('click', () => {
    activeSubTab = 'orders';
    tabOrdersBtn.className = 'btn btn-primary';
    tabMenuBtn.className = 'btn btn-secondary';
    tabBannersBtn.className = 'btn btn-secondary';
    addBtn.style.display = 'none';
    addBannerBtn.style.display = 'none';
    renderOrdersTable();
  });

  tabBannersBtn.addEventListener('click', () => {
    activeSubTab = 'banners';
    tabBannersBtn.className = 'btn btn-primary';
    tabMenuBtn.className = 'btn btn-secondary';
    tabOrdersBtn.className = 'btn btn-secondary';
    addBtn.style.display = 'none';
    addBannerBtn.style.display = 'flex';
    renderBannersGrid();
  });

  addBtn.addEventListener('click', () => openFoodModal());
  addBannerBtn.addEventListener('click', () => openFoodBannerModal());
  await loadFood();
}
