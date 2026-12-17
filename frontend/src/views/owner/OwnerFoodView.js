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
    let currentImageUrl = existing?.image || existing?.image_url || '';
    let isUploading = false;
    let isSaving = false;
    const submitLabel = isEdit ? 'Save Changes' : 'Create Item';

    modalRoot.innerHTML = `
      <div class="food-banner-modal-backdrop">
        <section class="food-banner-modal food-item-modal" role="dialog" aria-modal="true" aria-labelledby="food-modal-title">
          <header class="food-banner-modal-header">
            <div>
              <p class="food-banner-modal-eyebrow">HOTEL ADMIN · FOOD MENU</p>
              <h2 id="food-modal-title">${isEdit ? 'Edit food item' : 'Add food item'}</h2>
              <p class="food-banner-modal-subtitle">
                ${isEdit ? 'Update this dish and its menu availability.' : 'Add a dish to your hotel menu.'}
              </p>
            </div>
            <button type="button" id="close-food-modal" class="food-banner-modal-close" aria-label="Close dialog">×</button>
          </header>

          <form id="food-form" class="food-banner-modal-form">
            <div class="food-banner-modal-body">
              <div class="food-banner-form-grid">
                <div class="food-banner-field food-banner-field-wide">
                  <label class="food-banner-label" for="food-name-input">Dish name <span>Required</span></label>
                  <input type="text" name="name" id="food-name-input" class="form-input" placeholder="e.g. Kolkata Mutton Biryani" required />
                </div>

                <div class="food-banner-field">
                  <label class="food-banner-label" for="food-category-input">Category <span>Required</span></label>
                  <select name="category" id="food-category-input" class="form-input" required>
                    ${FOOD_CATEGORIES.map((category) => `<option value="${category}">${category}</option>`).join('')}
                  </select>
                </div>
                <div class="food-banner-field">
                  <label class="food-banner-label" for="food-price-input">Price (INR) <span>Required</span></label>
                  <input type="number" name="price" id="food-price-input" class="form-input" min="1" step="1" required />
                </div>

                <div class="food-banner-field food-banner-field-wide">
                  <label class="food-banner-label">Food image <span>Optional</span></label>
                  <input type="hidden" name="image" id="food-image-url" />
                  <div class="food-item-image-layout">
                    <div class="food-item-image-preview">
                      <img id="food-image-preview" alt="Food item preview" hidden />
                      <div id="food-image-placeholder" class="food-banner-image-placeholder">
                        <span class="food-banner-placeholder-icon" aria-hidden="true">▧</span>
                        <strong>Food photo preview</strong>
                        <span>Choose an image to preview it here.</span>
                      </div>
                    </div>
                    <div class="food-item-image-controls">
                      <p class="food-item-image-help">JPG, JPEG, PNG or WEBP. Maximum file size: 5 MB.</p>
                      <input type="file" id="food-image-file" accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden />
                      <div class="food-item-image-actions">
                        <button type="button" id="food-image-choose" class="btn btn-secondary">Choose Image</button>
                        <button type="button" id="food-image-remove" class="btn btn-secondary" hidden>Remove</button>
                      </div>
                      <div id="food-image-status" class="food-banner-upload-status" role="status" aria-live="polite"></div>
                    </div>
                  </div>
                </div>

                <div class="food-banner-field food-banner-field-wide">
                  <label class="food-banner-label" for="food-description-input">Description</label>
                  <textarea name="description" id="food-description-input" class="form-input food-item-description" rows="3" placeholder="Describe the dish and its ingredients"></textarea>
                </div>

                <div class="food-item-options food-banner-field-wide">
                  <label class="food-item-option" for="food-vegetarian-input">
                    <input type="checkbox" name="isVegetarian" id="food-vegetarian-input" />
                    <span><strong>Vegetarian</strong><small>Mark this dish as vegetarian.</small></span>
                  </label>
                  <label class="food-item-option" for="food-available-input">
                    <input type="checkbox" name="isAvailable" id="food-available-input" />
                    <span><strong>Available</strong><small>Show this item as available to order.</small></span>
                  </label>
                </div>
              </div>
            </div>

            <footer class="food-banner-modal-footer">
              <button type="button" id="cancel-food-modal" class="btn btn-secondary">Cancel</button>
              <button type="submit" id="food-submit-button" class="btn btn-primary">${submitLabel}</button>
            </footer>
          </form>
        </section>
      </div>
    `;

    const closeModal = () => { modalRoot.innerHTML = ''; };
    const foodForm = modalRoot.querySelector('#food-form');
    const closeButton = modalRoot.querySelector('#close-food-modal');
    const cancelButton = modalRoot.querySelector('#cancel-food-modal');
    const nameInput = modalRoot.querySelector('#food-name-input');
    const categoryInput = modalRoot.querySelector('#food-category-input');
    const priceInput = modalRoot.querySelector('#food-price-input');
    const descriptionInput = modalRoot.querySelector('#food-description-input');
    const vegetarianInput = modalRoot.querySelector('#food-vegetarian-input');
    const availableInput = modalRoot.querySelector('#food-available-input');
    const imageUrlInput = modalRoot.querySelector('#food-image-url');
    const imagePreview = modalRoot.querySelector('#food-image-preview');
    const imagePlaceholder = modalRoot.querySelector('#food-image-placeholder');
    const imageFileInput = modalRoot.querySelector('#food-image-file');
    const chooseImageButton = modalRoot.querySelector('#food-image-choose');
    const removeImageButton = modalRoot.querySelector('#food-image-remove');
    const imageStatus = modalRoot.querySelector('#food-image-status');
    const submitButton = modalRoot.querySelector('#food-submit-button');
    let previewedImageUrl = null;

    nameInput.value = existing?.name || '';
    categoryInput.value = existing?.category || FOOD_CATEGORIES[0];
    priceInput.value = existing?.price ?? '';
    descriptionInput.value = existing?.description || '';
    vegetarianInput.checked = existing?.isVegetarian !== false;
    availableInput.checked = existing?.isAvailable !== false;

    const setImageStatus = (message, state = '') => {
      imageStatus.textContent = message;
      imageStatus.dataset.state = state;
    };

    const updateControls = () => {
      const busy = isUploading || isSaving;
      submitButton.disabled = busy;
      chooseImageButton.disabled = busy;
      removeImageButton.disabled = busy;
      imageFileInput.disabled = busy;
      closeButton.disabled = busy;
      cancelButton.disabled = busy;
      submitButton.textContent = isSaving
        ? (isEdit ? 'Saving…' : 'Creating…')
        : submitLabel;
      chooseImageButton.textContent = isUploading
        ? 'Uploading…'
        : (currentImageUrl ? 'Replace Image' : 'Choose Image');
      foodForm.querySelectorAll('input:not([type="file"]), select, textarea').forEach((field) => {
        field.disabled = isSaving;
      });
      imageFileInput.disabled = busy;
    };

    const syncImagePreview = () => {
      const url = currentImageUrl.trim();
      imageUrlInput.value = url;
      if (url !== previewedImageUrl) {
        previewedImageUrl = url;
        imagePreview.hidden = true;
        imagePlaceholder.hidden = false;
        if (url) {
          imagePreview.src = url;
        } else {
          imagePreview.removeAttribute('src');
        }
      }
      removeImageButton.hidden = !url;
    };

    imagePreview.addEventListener('load', () => {
      imagePreview.hidden = false;
      imagePlaceholder.hidden = true;
    });
    imagePreview.addEventListener('error', () => {
      imagePreview.hidden = true;
      imagePlaceholder.hidden = false;
      setImageStatus('The current image could not be loaded. Choose a replacement image.', 'error');
    });

    syncImagePreview();
    if (currentImageUrl) {
      setImageStatus('Current image loaded. It will be kept unless you replace or remove it.', 'success');
    }
    updateControls();

    closeButton.addEventListener('click', closeModal);
    cancelButton.addEventListener('click', closeModal);
    chooseImageButton.addEventListener('click', () => imageFileInput.click());
    removeImageButton.addEventListener('click', () => {
      currentImageUrl = '';
      setImageStatus('Image removed. Save the item to apply this change.', '');
      syncImagePreview();
    });

    imageFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
      if (!allowedTypes.has(String(file.type || '').toLowerCase())) {
        setImageStatus('Unsupported file type. Choose a JPG, JPEG, PNG, or WEBP image.', 'error');
        imageFileInput.value = '';
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setImageStatus('Image exceeds the 5 MB limit. Choose a smaller file.', 'error');
        imageFileInput.value = '';
        return;
      }
      const hotelId = activeHotel?.id || activeHotel?._id;
      if (!hotelId) {
        setImageStatus('Hotel details are unavailable. Refresh the page and try again.', 'error');
        imageFileInput.value = '';
        return;
      }

      try {
        isUploading = true;
        updateControls();
        setImageStatus('Uploading image to Cloudinary…', 'loading');
        const result = await api.uploadFoodItemImage(file, hotelId, (percent) => {
          setImageStatus(`Uploading image to Cloudinary… ${percent}%`, 'loading');
        });
        const secureUrl = result.secure_url || result.url || '';
        if (!secureUrl.startsWith('https://')) {
          throw new Error('Image upload did not return a secure HTTPS URL.');
        }
        currentImageUrl = secureUrl;
        syncImagePreview();
        setImageStatus('Image uploaded securely and is ready to save.', 'success');
      } catch (err) {
        setImageStatus(err.message || 'Image upload failed. Try again.', 'error');
      } finally {
        isUploading = false;
        updateControls();
        imageFileInput.value = '';
      }
    });

    foodForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isUploading || isSaving) return;
      const fd = new FormData(e.target);
      const payload = {
        name: String(fd.get('name') || '').trim(),
        category: String(fd.get('category') || 'Indian'),
        price: Number(fd.get('price')),
        image: String(fd.get('image') || '').trim(),
        description: String(fd.get('description') || '').trim(),
        isVegetarian: fd.get('isVegetarian') === 'on',
        isAvailable: fd.get('isAvailable') === 'on',
        hotel_id: activeHotel?.id || activeHotel?._id,
      };
      try {
        isSaving = true;
        updateControls();
        if (isEdit) {
          await api.updateFoodItem(existing.id || existing._id, payload);
        } else {
          await api.createFoodItem(payload);
        }
        closeModal();
        await loadFood();
      } catch (err) {
        alert(err.message || 'Failed to save food item');
      } finally {
        isSaving = false;
        updateControls();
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
    let isSaving = false;
    const submitLabel = isEdit ? 'Save Banner' : 'Publish Banner';

    modalRoot.innerHTML = `
      <div class="food-banner-modal-backdrop">
        <section class="food-banner-modal" role="dialog" aria-modal="true" aria-labelledby="fb-modal-title">
          <header class="food-banner-modal-header">
            <div>
              <p class="food-banner-modal-eyebrow">HOTEL ADMIN · FOOD BANNERS</p>
              <h2 id="fb-modal-title">${isEdit ? 'Edit food banner' : 'Create food banner'}</h2>
              <p class="food-banner-modal-subtitle">
                ${isEdit ? 'Update the promotion shown in your hotel’s Food Details.' : 'Create a polished promotion for your hotel’s Food Details.'}
              </p>
            </div>
            <button type="button" id="close-fb-modal" class="food-banner-modal-close" aria-label="Close dialog">×</button>
          </header>

          <form id="fb-form" class="food-banner-modal-form">
            <div class="food-banner-modal-body">
              <div class="food-banner-form-grid">
                <div class="food-banner-field food-banner-field-wide">
                  <label class="food-banner-label" for="fb-image-input">Banner image <span>Required</span></label>
                  <div class="food-banner-upload-row">
                    <input type="url" name="image" id="fb-image-input" class="form-input" placeholder="Paste an image URL" autocomplete="url" />
                    <button type="button" id="fb-upload-trigger" class="btn btn-secondary food-banner-upload-button">
                      <span aria-hidden="true">↑</span> Upload image
                    </button>
                    <input type="file" id="fb-file-input" accept="image/png,image/jpeg,image/webp" hidden />
                  </div>
                  <div id="fb-upload-status" class="food-banner-upload-status" role="status" aria-live="polite"></div>
                  <div class="food-banner-image-preview" aria-label="Uploaded banner image preview">
                    <img id="fb-upload-preview-img" alt="Selected banner" hidden />
                    <div id="fb-upload-preview-empty" class="food-banner-image-placeholder">
                      <span class="food-banner-placeholder-icon" aria-hidden="true">▧</span>
                      <strong>Banner image preview</strong>
                      <span>Upload an image or paste a URL to preview it here.</span>
                    </div>
                  </div>
                </div>

                <div class="food-banner-field">
                  <label class="food-banner-label" for="fb-title-input">Title</label>
                  <input type="text" name="title" id="fb-title-input" class="form-input" placeholder="Weekend Biryani Feast" />
                </div>
                <div class="food-banner-field">
                  <label class="food-banner-label" for="fb-offer-input">Offer badge <span>Optional</span></label>
                  <input type="text" name="offerText" id="fb-offer-input" class="form-input" placeholder="10% OFF" />
                </div>

                <div class="food-banner-field food-banner-field-wide">
                  <label class="food-banner-label" for="fb-subtitle-input">Subtitle / description</label>
                  <input type="text" name="subtitle" id="fb-subtitle-input" class="form-input" placeholder="Freshly prepared chef specials" />
                </div>

                <div class="food-banner-field">
                  <label class="food-banner-label" for="fb-cta-input">CTA label <span>Optional</span></label>
                  <input type="text" name="ctaLabel" id="fb-cta-input" class="form-input" placeholder="Order Now" />
                </div>
                <div class="food-banner-field">
                  <label class="food-banner-label" for="fb-order-input">Display order</label>
                  <input type="number" name="displayOrder" id="fb-order-input" class="form-input" min="0" step="1" />
                </div>

                <label class="food-banner-active-row food-banner-field-wide" for="fb-active-input">
                  <span>
                    <strong>Active banner</strong>
                    <small>Show this banner in Food Details.</small>
                  </span>
                  <input type="checkbox" name="isActive" id="fb-active-input" />
                </label>

                <div class="food-banner-field food-banner-field-wide" style="padding: 12px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; display: grid; gap: 10px;">
                  <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600;">
                    <input type="checkbox" name="discountEnabled" id="fb-discount-enabled" ${existing?.discountEnabled ? 'checked' : ''} />
                    <span>Enable Real Food Percentage Discount</span>
                  </label>
                  <div style="display: grid; grid-template-columns: 110px 1fr 1fr; gap: 8px;">
                    <div>
                      <label class="food-banner-label" for="fb-discount-pct">Discount (%)</label>
                      <input type="number" name="discountPercentage" id="fb-discount-pct" class="form-input" min="0" max="90" value="${existing?.discountPercentage ?? 0}" />
                    </div>
                    <div>
                      <label class="food-banner-label" for="fb-valid-from">Valid From</label>
                      <input type="date" name="offerValidFrom" id="fb-valid-from" class="form-input" value="${existing?.offerValidFrom ? String(existing.offerValidFrom).slice(0, 10) : ''}" />
                    </div>
                    <div>
                      <label class="food-banner-label" for="fb-valid-until">Valid Until</label>
                      <input type="date" name="offerValidUntil" id="fb-valid-until" class="form-input" value="${existing?.offerValidUntil ? String(existing.offerValidUntil).slice(0, 10) : ''}" />
                    </div>
                  </div>
                </div>

                <div class="food-banner-field food-banner-field-wide">
                  <div class="food-banner-preview-heading">
                    <label class="food-banner-label" for="fb-preview-card">Live preview</label>
                    <span>Updates as you edit</span>
                  </div>
                  <div id="fb-preview-card" class="food-banner-live-preview">
                    <img id="fb-preview-img" alt="" aria-hidden="true" hidden />
                    <div id="fb-preview-empty" class="food-banner-live-placeholder">Your image will appear here</div>
                    <div class="food-banner-live-overlay">
                      <span id="fb-preview-offer" class="food-banner-preview-offer" hidden></span>
                      <div class="food-banner-preview-content">
                        <div>
                          <div id="fb-preview-title" class="food-banner-preview-title">Banner Title</div>
                          <div id="fb-preview-sub" class="food-banner-preview-subtitle"></div>
                        </div>
                        <span id="fb-preview-cta" class="food-banner-preview-cta" hidden></span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <footer class="food-banner-modal-footer">
              <button type="button" id="cancel-fb-modal" class="btn btn-secondary">Cancel</button>
              <button type="submit" id="fb-submit-button" class="btn btn-primary">${submitLabel}</button>
            </footer>
          </form>
        </section>
      </div>
    `;

    const closeModal = () => { modalRoot.innerHTML = ''; };
    const closeButton = modalRoot.querySelector('#close-fb-modal');
    const cancelButton = modalRoot.querySelector('#cancel-fb-modal');
    const imgInput = modalRoot.querySelector('#fb-image-input');
    const previewImg = modalRoot.querySelector('#fb-preview-img');
    const uploadPreviewImg = modalRoot.querySelector('#fb-upload-preview-img');
    const uploadPreviewEmpty = modalRoot.querySelector('#fb-upload-preview-empty');
    const previewEmpty = modalRoot.querySelector('#fb-preview-empty');
    const uploadStatus = modalRoot.querySelector('#fb-upload-status');
    const titleInput = modalRoot.querySelector('#fb-title-input');
    const subInput = modalRoot.querySelector('#fb-subtitle-input');
    const offerInput = modalRoot.querySelector('#fb-offer-input');
    const ctaInput = modalRoot.querySelector('#fb-cta-input');
    const orderInput = modalRoot.querySelector('#fb-order-input');
    const activeInput = modalRoot.querySelector('#fb-active-input');
    const fileInput = modalRoot.querySelector('#fb-file-input');
    const uploadButton = modalRoot.querySelector('#fb-upload-trigger');
    const submitButton = modalRoot.querySelector('#fb-submit-button');
    let previewedImageUrl = null;

    imgInput.value = currentImageUrl;
    titleInput.value = existing?.title || '';
    subInput.value = existing?.subtitle || '';
    offerInput.value = existing?.offerText || '';
    ctaInput.value = existing?.ctaLabel || '';
    orderInput.value = existing?.displayOrder ?? 0;
    activeInput.checked = existing?.isActive !== false;

    const setUploadStatus = (message, state = '') => {
      uploadStatus.textContent = message;
      uploadStatus.dataset.state = state;
    };

    const updateControls = () => {
      const busy = isUploading || isSaving;
      submitButton.disabled = busy;
      uploadButton.disabled = busy;
      fileInput.disabled = busy;
      cancelButton.disabled = busy;
      closeButton.disabled = busy;
      submitButton.textContent = isSaving
        ? (isEdit ? 'Saving…' : 'Publishing…')
        : submitLabel;
      uploadButton.textContent = isUploading ? 'Uploading…' : '↑  Upload image';
    };

    const syncPreview = () => {
      const url = imgInput.value.trim();
      if (url !== previewedImageUrl) {
        previewedImageUrl = url;
        uploadPreviewImg.hidden = true;
        uploadPreviewEmpty.hidden = false;
        previewImg.hidden = true;
        previewEmpty.hidden = false;
        if (url) {
          uploadPreviewImg.src = url;
          previewImg.src = url;
        } else {
          uploadPreviewImg.removeAttribute('src');
          previewImg.removeAttribute('src');
        }
      }
      modalRoot.querySelector('#fb-preview-title').textContent = titleInput.value.trim() || 'Banner Title';
      modalRoot.querySelector('#fb-preview-sub').textContent = subInput.value.trim();
      const offerEl = modalRoot.querySelector('#fb-preview-offer');
      offerEl.textContent = offerInput.value.trim();
      offerEl.hidden = !offerInput.value.trim();
      const ctaEl = modalRoot.querySelector('#fb-preview-cta');
      ctaEl.textContent = ctaInput.value.trim();
      ctaEl.hidden = !ctaInput.value.trim();
    };

    uploadPreviewImg.addEventListener('load', () => {
      uploadPreviewImg.hidden = false;
      uploadPreviewEmpty.hidden = true;
    });
    previewImg.addEventListener('load', () => {
      previewImg.hidden = false;
      previewEmpty.hidden = true;
    });
    uploadPreviewImg.addEventListener('error', () => {
      uploadPreviewImg.hidden = true;
      uploadPreviewEmpty.hidden = false;
    });
    previewImg.addEventListener('error', () => {
      previewImg.hidden = true;
      previewEmpty.hidden = false;
    });

    [imgInput, titleInput, subInput, offerInput, ctaInput].forEach((el) => el.addEventListener('input', syncPreview));
    syncPreview();
    updateControls();

    closeButton.addEventListener('click', closeModal);
    cancelButton.addEventListener('click', closeModal);
    uploadButton.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        isUploading = true;
        updateControls();
        setUploadStatus('Uploading to Cloudinary…', 'loading');
        const res = await api.uploadBannerImage(file, activeHotel?.id || null, (pct) => {
          setUploadStatus(`Uploading to Cloudinary… ${pct}%`, 'loading');
        });
        if (!res?.secure_url) {
          throw new Error('Image upload completed without returning an image URL.');
        }
        currentImageUrl = res.secure_url;
        currentPublicId = res.public_id || null;
        imgInput.value = currentImageUrl;
        syncPreview();
        setUploadStatus('Image uploaded successfully.', 'success');
      } catch (err) {
        setUploadStatus(err.message || 'Image upload failed.', 'error');
      } finally {
        isUploading = false;
        updateControls();
        fileInput.value = '';
      }
    });

    modalRoot.querySelector('#fb-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isUploading || isSaving) return;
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
        discountEnabled: fd.get('discountEnabled') === 'on',
        discountPercentage: Math.min(90, Math.max(0, Number(fd.get('discountPercentage')) || 0)),
        offerValidFrom: String(fd.get('offerValidFrom') || '').trim() || null,
        offerValidUntil: String(fd.get('offerValidUntil') || '').trim() || null,
        image,
        imagePublicId: currentPublicId,
      };
      try {
        isSaving = true;
        updateControls();
        if (isEdit) {
          await api.updateFoodBanner(existing.id, payload);
        } else {
          await api.createFoodBanner(payload);
        }
        closeModal();
        await loadFood();
      } catch (err) {
        alert(err.message || 'Failed to save food banner');
      } finally {
        isSaving = false;
        updateControls();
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
