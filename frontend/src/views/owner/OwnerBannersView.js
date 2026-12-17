import { api } from '../../services/api.js';

export async function renderOwnerBannersView(container) {
  let activeHotel = null;
  let banners = [];

  container.innerHTML = `
    <div class="card fade-in">
      <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <h2 class="card-title">Hotel Banners</h2>
          <p class="card-subtitle" id="banners-subtitle">Manage promotional slider images for your property.</p>
        </div>
        <button id="btn-add-banner" class="btn btn-primary" style="display: flex; align-items: center; gap: 8px;">
          <i data-lucide="plus"></i> Add Banner
        </button>
      </div>
      <div class="card-body">
        <div id="banners-loading" style="text-align: center; padding: 40px; color: #64748b;">
          <i data-lucide="loader-2" class="spin" style="width: 32px; height: 32px; margin-bottom: 12px;"></i>
          <p>Loading banners...</p>
        </div>
        <div style="background: rgba(128, 0, 32, 0.05); border: 1px solid rgba(128, 0, 32, 0.15); border-radius: 8px; padding: 10px 14px; margin-bottom: 20px; display: flex; align-items: center; gap: 10px;">
          <i data-lucide="sparkles" style="width: 16px; height: 16px; color: #800020; flex-shrink: 0;"></i>
          <span style="font-size: 13px; color: #475569;">
            The active promotional banner with the lowest display order automatically becomes your hotel's <strong>Primary Cover Photo</strong> across Property Details and Customer App.
          </span>
        </div>
        <div id="banners-error" class="alert alert-error" style="display: none; margin-bottom: 16px;"></div>
        <div id="banners-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; display: none;">
          <!-- Banners go here -->
        </div>
      </div>
    </div>

    <!-- Modal container root -->
    <div id="banner-modal-root"></div>
  `;

  if (window.lucide) window.lucide.createIcons();

  const grid = container.querySelector('#banners-grid');
  const loading = container.querySelector('#banners-loading');
  const errorEl = container.querySelector('#banners-error');
  const subtitleEl = container.querySelector('#banners-subtitle');
  const addBtn = container.querySelector('#btn-add-banner');
  const modalRoot = container.querySelector('#banner-modal-root');

  // Resolve authorized hotel
  try {
    const hotelRes = await api.getOwnerHotels();
    if (hotelRes && hotelRes.hotels && hotelRes.hotels.length > 0) {
      activeHotel = hotelRes.hotels[0];
      subtitleEl.textContent = `Manage promotional slider images for ${activeHotel.name}.`;
    }
  } catch (err) {
    console.warn('Could not fetch hotel details:', err.message);
  }

  async function loadBanners() {
    try {
      loading.style.display = 'block';
      grid.style.display = 'none';
      errorEl.style.display = 'none';

      const res = await api.get('/hotel-admin/banners');
      loading.style.display = 'none';

      if (!res.success) {
        errorEl.textContent = res.message || 'Failed to load banners.';
        errorEl.style.display = 'block';
        return;
      }

      banners = res.banners || [];
      grid.innerHTML = '';

      if (banners.length === 0) {
        grid.style.display = 'block';
        grid.innerHTML = `
          <div style="text-align: center; padding: 40px; color: #64748b; grid-column: 1 / -1; background: #f8fafc; border-radius: 12px; border: 1px dashed #cbd5e1;">
            <i data-lucide="image" style="width: 48px; height: 48px; margin-bottom: 16px; opacity: 0.5;"></i>
            <p style="font-weight: 500; font-size: 16px; margin-bottom: 8px;">No Banners Found</p>
            <p style="font-size: 14px; margin-bottom: 16px;">Upload your first promotional banner to showcase on the customer app and set your cover photo.</p>
            <button id="btn-empty-add-banner" class="btn btn-primary btn-sm" style="display: inline-flex; align-items: center; gap: 6px;">
              <i data-lucide="plus" style="width: 14px; height: 14px;"></i> Add Banner Now
            </button>
          </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        grid.querySelector('#btn-empty-add-banner')?.addEventListener('click', () => openBannerModal());
      } else {
        grid.style.display = 'grid';

        // Identify primary active banner (lowest sort_order, tie-broken by creation order)
        const activeBanners = banners
          .filter(b => b.is_active !== false && (b.image_url || b.cover_image))
          .slice()
          .sort((a, b) => {
            const orderDiff = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
            if (orderDiff !== 0) return orderDiff;
            return new Date(a.created_at || 0) - new Date(b.created_at || 0);
          });
        const primaryBannerId = activeBanners.length > 0 ? activeBanners[0].id : null;

        banners.forEach(b => {
          const isPrimary = b.id === primaryBannerId;
          const card = document.createElement('div');
          card.className = 'card';
          card.style.overflow = 'hidden';
          if (isPrimary) {
            card.style.border = '2px solid #800020';
            card.style.boxShadow = '0 4px 14px rgba(128, 0, 32, 0.15)';
          }
          card.innerHTML = `
            <div style="height: 160px; background: #e2e8f0; position: relative;">
              <img src="${b.image_url}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.src='https://via.placeholder.com/400x200?text=Invalid+Image'" />
              ${!b.is_active ? '<div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; letter-spacing: 0.05em;">INACTIVE</div>' : ''}
              ${isPrimary ? `
                <div style="position: absolute; top: 8px; left: 8px; background: #800020; color: #ffffff; padding: 2px 8px; border-radius: 6px; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 2px 4px rgba(0,0,0,0.3); letter-spacing: 0.03em;">
                  <i data-lucide="star" style="width: 11px; height: 11px; fill: #fbbf24; stroke: #fbbf24;"></i> PRIMARY COVER PHOTO
                </div>
              ` : ''}
              <div style="position: absolute; top: 8px; right: 8px; background: ${b.is_active ? '#10b981' : '#64748b'}; color: white; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600;">
                ${b.is_active ? 'ACTIVE' : 'INACTIVE'}
              </div>
              ${b.offer_badge_enabled && b.offer_badge_text ? `
                <div style="position: absolute; bottom: 8px; right: 8px; background: ${b.offer_badge_color || '#FF6A00'}; color: #ffffff; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; box-shadow: 0 2px 6px rgba(0,0,0,0.28);">
                  ${b.offer_badge_text}
                </div>
              ` : ''}
            </div>
            <div style="padding: 16px;">
              <h4 style="margin: 0 0 4px 0; font-size: 15px; color: #0f172a; font-weight: 600;">${b.title || 'Untitled Banner'}</h4>
              <p style="margin: 0 0 16px 0; font-size: 13px; color: #64748b;">
                Display Order: <strong>${b.sort_order ?? 0}</strong>
                ${isPrimary ? '<span style="margin-left: 6px; color: #800020; font-weight: 600;">(Syncs as Hotel Cover)</span>' : ''}
              </p>
              
              <div style="display: flex; justify-content: space-between; border-top: 1px solid #f1f5f9; padding-top: 12px;">
                <button class="btn-edit" data-id="${b.id}" style="background: none; border: none; color: #3b82f6; font-weight: 500; cursor: pointer; padding: 4px; display: inline-flex; align-items: center; gap: 4px;">
                  <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i> Edit
                </button>
                <button class="btn-toggle" data-id="${b.id}" data-active="${b.is_active}" style="background: none; border: none; color: ${b.is_active ? '#f59e0b' : '#10b981'}; font-weight: 500; cursor: pointer; padding: 4px;">
                  ${b.is_active ? 'Disable' : 'Enable'}
                </button>
                <button class="btn-delete" data-id="${b.id}" style="background: none; border: none; color: #ef4444; font-weight: 500; cursor: pointer; padding: 4px; display: inline-flex; align-items: center; gap: 4px;">
                  <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i> Delete
                </button>
              </div>
            </div>
          `;
          grid.appendChild(card);
        });

        // Attach events
        grid.querySelectorAll('.btn-edit').forEach(btn => {
          btn.addEventListener('click', () => {
            const banner = banners.find(x => x.id === btn.dataset.id);
            if (banner) openBannerModal(banner);
          });
        });

        grid.querySelectorAll('.btn-toggle').forEach(btn => {
          btn.addEventListener('click', async () => {
            const id = btn.dataset.id;
            const currentActive = btn.dataset.active === 'true';
            if (confirm(`Are you sure you want to ${currentActive ? 'disable' : 'enable'} this banner?`)) {
              try {
                btn.textContent = '...';
                await api.patch(`/hotel-admin/banners/${id}/status`, { is_active: !currentActive });
                window.showToast('Banner status updated', 'success');
                loadBanners();
              } catch (e) {
                window.showToast(e.message, 'error');
                loadBanners();
              }
            }
          });
        });

        grid.querySelectorAll('.btn-delete').forEach(btn => {
          btn.addEventListener('click', async () => {
            if (confirm('Are you sure you want to delete this banner permanently?')) {
              try {
                btn.textContent = '...';
                await api.delete(`/hotel-admin/banners/${btn.dataset.id}`);
                window.showToast('Banner deleted successfully', 'success');
                loadBanners();
              } catch (e) {
                window.showToast(e.message, 'error');
                loadBanners();
              }
            }
          });
        });
      }

      if (window.lucide) window.lucide.createIcons();
    } catch (e) {
      loading.style.display = 'none';
      errorEl.textContent = e.message;
      errorEl.style.display = 'block';
    }
  }

  function openBannerModal(existingBanner = null) {
    const isEdit = !!existingBanner;
    let activeImageUrl = existingBanner ? (existingBanner.image_url || existingBanner.cover_image || '') : '';
    let activePublicId = existingBanner ? existingBanner.image_public_id : null;
    let offerBadgeEnabled = existingBanner ? Boolean(existingBanner.offer_badge_enabled) : false;
    let offerBadgeText = existingBanner ? (existingBanner.offer_badge_text || '') : '';
    let offerBadgeColor = existingBanner ? (existingBanner.offer_badge_color || '#FF6A00') : '#FF6A00';
    let discountEnabled = existingBanner ? Boolean(existingBanner.discount_enabled) : false;
    let discountPercentage = existingBanner ? (Number(existingBanner.discount_percentage) || 0) : 0;
    let eligibleRoomIds = existingBanner && Array.isArray(existingBanner.eligible_room_ids) ? existingBanner.eligible_room_ids.map(String) : [];
    let offerValidFrom = existingBanner?.offer_valid_from ? String(existingBanner.offer_valid_from).slice(0, 10) : '';
    let offerValidUntil = existingBanner?.offer_valid_until ? String(existingBanner.offer_valid_until).slice(0, 10) : '';
    const hotelRooms = Array.isArray(activeHotel?.rooms) ? activeHotel.rooms : [];
    const sampleRoomRate = hotelRooms.length > 0 ? (Number(hotelRooms[0].price_per_night || hotelRooms[0].price) || 8500) : 8500;
    let isUploading = false;

    modalRoot.innerHTML = `
      <div class="modal-overlay active" id="modal-banner-overlay" style="display: flex;">
        <div class="modal-container" style="max-width: 540px; max-height: calc(100vh - 32px);">
          <div class="modal-header">
            <h3 class="modal-title">${isEdit ? 'Edit Banner' : 'Add New Promotional Banner'}</h3>
            <button class="modal-close-btn" id="modal-close"><i data-lucide="x"></i></button>
          </div>

          <form id="form-banner" style="display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; overflow: hidden; margin: 0;">
            <div class="modal-body" style="overflow-y: auto; flex: 1 1 auto; min-height: 0; padding: 20px;">
              <input type="hidden" id="banner-id" value="${existingBanner ? existingBanner.id : ''}" />

              <!-- Property Selection (Locked to authorized hotel) -->
              <div class="form-group" style="margin-bottom: 16px;">
                <label class="form-label">Associated Property</label>
                <div style="display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: var(--bg-surface-secondary, #f8fafc); border: 1px solid var(--border-light, #e2e8f0); border-radius: var(--radius-sm, 6px); font-size: 0.88rem; color: var(--text-main, #0f172a);">
                  <i data-lucide="building" style="width: 16px; height: 16px; color: var(--color-primary, #0ea5e9);"></i>
                  <strong>${activeHotel ? activeHotel.name : 'Authorized Hotel Property'}</strong>
                  ${activeHotel ? `<span style="font-size: 0.75rem; color: #64748b; margin-left: auto;">ID: ${activeHotel.id}</span>` : ''}
                </div>
              </div>

              <!-- Banner Title -->
              <div class="form-group" style="margin-bottom: 16px;">
                <label class="form-label" for="banner-title">Banner Title (Optional)</label>
                <input type="text" id="banner-title" class="form-input" placeholder="e.g. Summer Weekend Getaway Special" value="${existingBanner && existingBanner.title ? existingBanner.title : ''}" />
                <p style="font-size: 0.72rem; color: #64748b; margin-top: 4px;">Displayed as a headline caption on promotional hero carousels.</p>
              </div>

              <!-- Cloudinary Image Upload Area -->
              <div class="form-group" style="margin-bottom: 16px;">
                <label class="form-label" style="display: flex; justify-content: space-between; align-items: center;">
                  <span>Banner Image <span style="color: #ef4444;">*</span></span>
                  <span style="font-size: 0.72rem; color: #64748b; font-weight: normal;">Max 5 MB • JPG, PNG, WEBP</span>
                </label>

                <div class="room-photo-uploader">
                  <!-- Hidden Native File Input -->
                  <input type="file" id="banner-photo-file-input" accept="image/jpeg,image/jpg,image/png,image/webp" style="display: none;" />

                  <!-- Dropzone / Preview Area -->
                  <div class="upload-dropzone ${activeImageUrl ? 'has-preview' : ''}" id="banner-photo-dropzone">
                    ${activeImageUrl ? `
                      <div class="upload-preview-wrapper" id="upload-preview-container">
                        <img src="${activeImageUrl}" alt="Banner Preview" class="upload-preview-img" id="upload-preview-img" style="height: 160px; object-fit: cover; width: 100%; border-radius: 6px;" onerror="this.onerror=null; this.style.opacity='0.4';" />
                        <div class="upload-preview-badge">
                          <i data-lucide="check" style="width: 12px; height: 12px;"></i> Ready
                        </div>
                        <div class="upload-preview-actions">
                          <button type="button" class="upload-preview-btn" id="btn-replace-image">
                            <i data-lucide="refresh-cw" style="width: 13px; height: 13px;"></i> Replace
                          </button>
                          <button type="button" class="upload-preview-btn btn-remove" id="btn-remove-image">
                            <i data-lucide="trash-2" style="width: 13px; height: 13px;"></i> Remove
                          </button>
                        </div>
                      </div>
                    ` : `
                      <div class="upload-dropzone-content" id="upload-empty-content">
                        <div class="upload-dropzone-icon">
                          <i data-lucide="cloud-upload" style="width: 28px; height: 28px;"></i>
                        </div>
                        <div class="upload-dropzone-text" style="font-weight: 500; margin-top: 6px;">Drag & drop banner image here</div>
                        <div class="upload-dropzone-subtext" style="font-size: 0.75rem; color: #64748b; margin-bottom: 10px;">or click to browse from your device</div>
                        <button type="button" class="upload-btn-trigger" id="btn-browse-trigger">
                          <i data-lucide="upload" style="width: 14px; height: 14px;"></i> Upload Image
                        </button>
                      </div>
                    `}
                  </div>

                  <!-- Upload Progress Bar -->
                  <div class="upload-progress-container" id="upload-progress-box" style="display: none;">
                    <div class="upload-progress-info">
                      <span id="upload-progress-label">Uploading to Cloudinary...</span>
                      <span id="upload-progress-percent">0%</span>
                    </div>
                    <div class="upload-progress-bar-bg">
                      <div class="upload-progress-bar-fill" id="upload-progress-fill"></div>
                    </div>
                  </div>

                  <!-- Status message -->
                  <div id="upload-status-box" style="display: none; margin-top: 8px;"></div>
                </div>
              </div>

              <!-- Display Order & Status -->
              <div class="form-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px;">
                <div class="form-group">
                  <label class="form-label" for="banner-order">Display Order</label>
                  <input type="number" id="banner-order" class="form-input" min="0" value="${existingBanner ? existingBanner.sort_order ?? 0 : 0}" />
                  <p style="font-size: 0.72rem; color: #64748b; margin-top: 4px;">Lower numbers appear first.</p>
                </div>
                <div class="form-group">
                  <label class="form-label" for="banner-status">Status</label>
                  <select id="banner-status" class="form-input">
                    <option value="true" ${!existingBanner || existingBanner.is_active !== false ? 'selected' : ''}>Active</option>
                    <option value="false" ${existingBanner && existingBanner.is_active === false ? 'selected' : ''}>Inactive</option>
                  </select>
                  <p style="font-size: 0.72rem; color: #64748b; margin-top: 4px;">Active banners are visible to guests.</p>
                </div>
              </div>

              <!-- Configurable Offer Badge & Real Percentage Discount -->
              <div style="padding: 14px; border-radius: 10px; background: var(--bg-surface-secondary, #f8fafc); border: 1px solid var(--border-light, #e2e8f0); margin-bottom: 16px;">
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600; font-size: 0.88rem; margin-bottom: 10px;">
                  <input type="checkbox" id="banner-offer-enabled" ${offerBadgeEnabled ? 'checked' : ''} />
                  <span>Enable Offer Badge</span>
                </label>

                <div style="display: grid; grid-template-columns: 1fr 120px; gap: 10px; align-items: end; margin-bottom: 14px;">
                  <div class="form-group" style="margin-bottom: 0;">
                    <label class="form-label" for="banner-offer-text" style="font-size: 0.78rem;">Offer Badge Text</label>
                    <input type="text" id="banner-offer-text" class="form-input" maxlength="40" placeholder="e.g. Save 10%, Flat 20% OFF, Special Offer" value="${offerBadgeText}" />
                  </div>
                  <div class="form-group" style="margin-bottom: 0;">
                    <label class="form-label" for="banner-offer-color" style="font-size: 0.78rem;">Badge Color</label>
                    <input type="color" id="banner-offer-color" value="${offerBadgeColor}" style="width: 100%; height: 38px; border: 1px solid var(--border-light, #cbd5e1); border-radius: 6px; padding: 2px; cursor: pointer; background: #fff;" />
                  </div>
                </div>

                <div style="border-top: 1px solid var(--border-light, #e2e8f0); padding-top: 12px;">
                  <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600; font-size: 0.88rem; margin-bottom: 10px;">
                    <input type="checkbox" id="banner-discount-enabled" ${discountEnabled ? 'checked' : ''} />
                    <span>Enable Real Percentage Room Discount</span>
                  </label>

                  <div style="display: grid; grid-template-columns: 120px 1fr 1fr; gap: 10px; align-items: end; margin-bottom: 10px;">
                    <div class="form-group" style="margin-bottom: 0;">
                      <label class="form-label" for="banner-discount-pct" style="font-size: 0.78rem;">Discount (%)</label>
                      <input type="number" id="banner-discount-pct" class="form-input" min="0" max="90" step="1" value="${discountPercentage}" placeholder="10" />
                    </div>
                    <div class="form-group" style="margin-bottom: 0;">
                      <label class="form-label" for="banner-valid-from" style="font-size: 0.78rem;">Valid From (Optional)</label>
                      <input type="date" id="banner-valid-from" class="form-input" value="${offerValidFrom}" />
                    </div>
                    <div class="form-group" style="margin-bottom: 0;">
                      <label class="form-label" for="banner-valid-until" style="font-size: 0.78rem;">Valid Until (Optional)</label>
                      <input type="date" id="banner-valid-until" class="form-input" value="${offerValidUntil}" />
                    </div>
                  </div>

                  ${hotelRooms.length > 0 ? `
                    <div style="margin-bottom: 10px;">
                      <label class="form-label" style="font-size: 0.78rem; margin-bottom: 6px; display: block;">Eligible Rooms (Leave unchecked for all rooms)</label>
                      <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                        ${hotelRooms.map(r => `
                          <label style="display: inline-flex; align-items: center; gap: 5px; font-size: 0.78rem; background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px 8px; cursor: pointer;">
                            <input type="checkbox" class="banner-eligible-room-cb" value="${r.id}" ${eligibleRoomIds.includes(String(r.id)) ? 'checked' : ''} />
                            <span>${r.room_name || r.name} (₹${r.price_per_night || r.price})</span>
                          </label>
                        `).join('')}
                      </div>
                    </div>
                  ` : ''}

                  <div id="live-discount-price-preview" style="font-size: 0.8rem; padding: 8px 10px; border-radius: 6px; background: #FFF3EB; color: #9A3412; border: 1px solid #FFD6BA;"></div>
                </div>
              </div>

              <!-- Live Customer App Banner Preview -->
              <div class="form-group" style="margin-bottom: 4px;">
                <label class="form-label" style="font-size: 0.78rem;">Live Banner Preview</label>
                <div id="live-banner-preview-box" style="position: relative; height: 150px; border-radius: 14px; overflow: hidden; background: #1A1A2E; border: 1px solid #e2e8f0;">
                  <img id="live-banner-preview-img" src="${activeImageUrl || ''}" alt="Live Banner Preview" style="width: 100%; height: 100%; object-fit: cover; display: ${activeImageUrl ? 'block' : 'none'};" />
                  <div style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.62) 100%); display: flex; align-items: flex-end; justify-content: space-between; padding: 14px; gap: 10px;">
                    <div id="live-banner-preview-title" style="color: #fff; font-weight: 800; font-size: 16px; line-height: 1.25; font-family: Georgia, serif;">
                      ${existingBanner?.title || 'Your little Bengal escape'}
                    </div>
                    <span id="live-banner-preview-badge" style="background: ${offerBadgeColor}; color: #fff; font-size: 11px; font-weight: 800; padding: 5px 11px; border-radius: 999px; white-space: nowrap; display: ${offerBadgeEnabled && offerBadgeText ? 'inline-block' : 'none'};">
                      ${offerBadgeText}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Pinned Action Footer -->
            <div class="modal-footer" style="flex-shrink: 0; background: var(--bg-surface-secondary, #f8fafc); border-top: 1px solid var(--border-light, #e2e8f0); padding: 14px 20px; z-index: 10;">
              <button type="button" class="btn btn-secondary" id="btn-cancel-banner">Cancel</button>
              <button type="submit" class="btn btn-primary" id="btn-save-banner">
                ${isEdit ? 'Update Banner' : 'Save Banner'}
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    const fileInput = modalRoot.querySelector('#banner-photo-file-input');
    const dropzone = modalRoot.querySelector('#banner-photo-dropzone');
    const progressBox = modalRoot.querySelector('#upload-progress-box');
    const progressFill = modalRoot.querySelector('#upload-progress-fill');
    const progressPercent = modalRoot.querySelector('#upload-progress-percent');
    const progressLabel = modalRoot.querySelector('#upload-progress-label');
    const statusBox = modalRoot.querySelector('#upload-status-box');
    const saveBtn = modalRoot.querySelector('#btn-save-banner');
    const form = modalRoot.querySelector('#form-banner');

    function showStatus(message, type = 'info') {
      if (!statusBox) return;
      statusBox.className = `upload-status-msg ${type}`;
      statusBox.innerHTML = `
        <i data-lucide="${type === 'error' ? 'alert-triangle' : (type === 'success' ? 'check-circle-2' : 'info')}" style="width: 14px; height: 14px; flex-shrink: 0;"></i>
        <span>${message}</span>
      `;
      statusBox.style.display = 'flex';
      if (window.lucide) window.lucide.createIcons();
    }

    function clearStatus() {
      if (statusBox) {
        statusBox.style.display = 'none';
        statusBox.innerHTML = '';
      }
    }

    function syncLiveBannerPreview() {
      const liveImg = modalRoot.querySelector('#live-banner-preview-img');
      const liveTitle = modalRoot.querySelector('#live-banner-preview-title');
      const liveBadge = modalRoot.querySelector('#live-banner-preview-badge');
      const pricePreview = modalRoot.querySelector('#live-discount-price-preview');
      const titleInput = modalRoot.querySelector('#banner-title');
      const offerEnabledInput = modalRoot.querySelector('#banner-offer-enabled');
      const offerTextInput = modalRoot.querySelector('#banner-offer-text');
      const offerColorInput = modalRoot.querySelector('#banner-offer-color');
      const discEnabledInput = modalRoot.querySelector('#banner-discount-enabled');
      const discPctInput = modalRoot.querySelector('#banner-discount-pct');

      offerBadgeEnabled = Boolean(offerEnabledInput?.checked);
      offerBadgeText = (offerTextInput?.value || '').trim();
      offerBadgeColor = offerColorInput?.value || '#FF6A00';
      discountEnabled = Boolean(discEnabledInput?.checked);
      discountPercentage = Math.min(90, Math.max(0, Number(discPctInput?.value) || 0));

      if (liveImg) {
        liveImg.src = activeImageUrl || '';
        liveImg.style.display = activeImageUrl ? 'block' : 'none';
      }
      if (liveTitle) {
        liveTitle.textContent = (titleInput?.value || '').trim() || 'Your little Bengal escape';
      }
      if (liveBadge) {
        const showBadge = offerBadgeEnabled && offerBadgeText.length > 0;
        liveBadge.style.display = showBadge ? 'inline-block' : 'none';
        liveBadge.style.background = offerBadgeColor;
        liveBadge.textContent = offerBadgeText;
      }
      if (pricePreview) {
        if (discountEnabled && discountPercentage > 0) {
          const discAmt = Math.round((sampleRoomRate * discountPercentage) / 100);
          const finalAmt = Math.max(0, sampleRoomRate - discAmt);
          pricePreview.innerHTML = `<strong>Price Preview:</strong> <s>₹${sampleRoomRate.toLocaleString('en-IN')}</s> → <strong>₹${finalAmt.toLocaleString('en-IN')}/night</strong> (You Save ₹${discAmt.toLocaleString('en-IN')} · ${discountPercentage}% OFF)`;
        } else {
          pricePreview.textContent = `No percentage discount active (Room base: ₹${sampleRoomRate.toLocaleString('en-IN')}/night).`;
        }
      }
    }

    let discountTouchedManually = Boolean(existingBanner);

    function syncOfferBadgeToDiscount(event) {
      const targetId = event?.target?.id;
      if (targetId === 'banner-discount-enabled' || targetId === 'banner-discount-pct') {
        discountTouchedManually = true;
      }
      if (
        !discountTouchedManually &&
        (targetId === 'banner-offer-enabled' || targetId === 'banner-offer-text')
      ) {
        const badgeChecked = Boolean(modalRoot.querySelector('#banner-offer-enabled')?.checked);
        const badgeText = modalRoot.querySelector('#banner-offer-text')?.value || '';
        const pctMatch = badgeText.match(/(\d+(?:\.\d+)?)/);
        const parsedPct = pctMatch ? Math.min(90, Math.max(0, Number(pctMatch[1]))) : 0;
        const discCheckbox = modalRoot.querySelector('#banner-discount-enabled');
        const discPctInput = modalRoot.querySelector('#banner-discount-pct');
        if (badgeChecked && parsedPct > 0 && discCheckbox && discPctInput) {
          discCheckbox.checked = true;
          discPctInput.value = String(parsedPct);
        }
      }
      syncLiveBannerPreview();
    }

    ['#banner-title', '#banner-offer-text', '#banner-offer-color', '#banner-offer-enabled', '#banner-discount-enabled', '#banner-discount-pct'].forEach(sel => {
      const el = modalRoot.querySelector(sel);
      el?.addEventListener('input', syncOfferBadgeToDiscount);
      el?.addEventListener('change', syncOfferBadgeToDiscount);
    });
    syncLiveBannerPreview();

    function renderPreview(url) {
      activeImageUrl = url;
      dropzone.className = 'upload-dropzone has-preview';
      dropzone.innerHTML = `
        <div class="upload-preview-wrapper" id="upload-preview-container">
          <img src="${url}" alt="Banner Preview" class="upload-preview-img" id="upload-preview-img" style="height: 160px; object-fit: cover; width: 100%; border-radius: 6px;" />
          <div class="upload-preview-badge">
            <i data-lucide="check" style="width: 12px; height: 12px;"></i> Ready
          </div>
          <div class="upload-preview-actions">
            <button type="button" class="upload-preview-btn" id="btn-replace-image">
              <i data-lucide="refresh-cw" style="width: 13px; height: 13px;"></i> Replace
            </button>
            <button type="button" class="upload-preview-btn btn-remove" id="btn-remove-image">
              <i data-lucide="trash-2" style="width: 13px; height: 13px;"></i> Remove
            </button>
          </div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      bindPreviewEvents();
      syncLiveBannerPreview();
    }

    function renderEmptyDropzone() {
      activeImageUrl = '';
      activePublicId = null;
      dropzone.className = 'upload-dropzone';
      dropzone.innerHTML = `
        <div class="upload-dropzone-content" id="upload-empty-content">
          <div class="upload-dropzone-icon">
            <i data-lucide="cloud-upload" style="width: 28px; height: 28px;"></i>
          </div>
          <div class="upload-dropzone-text" style="font-weight: 500; margin-top: 6px;">Drag & drop banner image here</div>
          <div class="upload-dropzone-subtext" style="font-size: 0.75rem; color: #64748b; margin-bottom: 10px;">or click to browse from your device</div>
          <button type="button" class="upload-btn-trigger" id="btn-browse-trigger">
            <i data-lucide="upload" style="width: 14px; height: 14px;"></i> Upload Image
          </button>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      bindEmptyEvents();
      syncLiveBannerPreview();
    }

    async function handleFileSelection(file) {
      if (!file) return;

      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      const fileExt = file.name ? file.name.split('.').pop().toLowerCase() : '';
      const validExtensions = ['jpg', 'jpeg', 'png', 'webp'];
      const isMimeValid = allowedTypes.includes((file.type || '').toLowerCase());
      const isExtValid = validExtensions.includes(fileExt);

      if (!isMimeValid && !isExtValid) {
        showStatus('Invalid file format. Please upload a JPG, JPEG, PNG, or WEBP image.', 'error');
        return;
      }

      const maxSize = 5 * 1024 * 1024;
      if (file.size > maxSize) {
        showStatus(`File size exceeds 5 MB limit (${(file.size / (1024 * 1024)).toFixed(2)} MB). Please select a smaller file.`, 'error');
        return;
      }

      clearStatus();
      isUploading = true;
      if (saveBtn) saveBtn.disabled = true;

      const previousUrl = activeImageUrl;
      let localPreviewUrl = null;
      try {
        localPreviewUrl = URL.createObjectURL(file);
        renderPreview(localPreviewUrl);
      } catch (_) {}

      progressBox.style.display = 'flex';
      progressFill.style.width = '5%';
      progressPercent.textContent = '5%';
      progressLabel.textContent = `Uploading ${file.name}...`;

      try {
        const uploadResult = await api.uploadBannerImage(file, activeHotel ? activeHotel.id : null, (percent) => {
          progressFill.style.width = `${percent}%`;
          progressPercent.textContent = `${percent}%`;
        });

        const remoteUrl = uploadResult.secure_url || uploadResult.url;
        if (!remoteUrl) {
          throw new Error('Upload succeeded but no Cloudinary image URL was returned.');
        }

        activeImageUrl = remoteUrl;
        activePublicId = uploadResult.public_id || null;
        renderPreview(activeImageUrl);
        showStatus('Image uploaded securely to Cloudinary! Click Save Banner to publish.', 'success');
      } catch (err) {
        console.error('Banner upload failed:', err);
        if (previousUrl) renderPreview(previousUrl);
        else renderEmptyDropzone();
        showStatus(err.message || 'Image upload failed. Please check network or Cloudinary configuration.', 'error');
      } finally {
        if (localPreviewUrl) {
          try { URL.revokeObjectURL(localPreviewUrl); } catch (_) {}
        }
        isUploading = false;
        progressBox.style.display = 'none';
        if (saveBtn) saveBtn.disabled = false;
        if (fileInput) fileInput.value = '';
      }
    }

    function bindEmptyEvents() {
      const browseBtn = dropzone.querySelector('#btn-browse-trigger');
      browseBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput?.click();
      });
    }

    function bindPreviewEvents() {
      dropzone.querySelector('#btn-replace-image')?.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput?.click();
      });

      dropzone.querySelector('#btn-remove-image')?.addEventListener('click', (e) => {
        e.stopPropagation();
        renderEmptyDropzone();
        clearStatus();
      });
    }

    if (activeImageUrl) {
      bindPreviewEvents();
    } else {
      bindEmptyEvents();
    }

    dropzone.addEventListener('click', () => {
      if (!activeImageUrl && !isUploading) {
        fileInput?.click();
      }
    });

    fileInput?.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleFileSelection(e.target.files[0]);
      }
    });

    ['dragenter', 'dragover'].forEach(eventName => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach(eventName => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-over');
      });
    });

    dropzone.addEventListener('drop', (e) => {
      if (isUploading) return;
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        handleFileSelection(files[0]);
      }
    });

    if (activeImageUrl) {
      bindPreviewEvents();
    } else {
      bindEmptyEvents();
    }

    const closeModal = () => {
      modalRoot.innerHTML = '';
    };

    modalRoot.querySelector('#modal-close')?.addEventListener('click', closeModal);
    modalRoot.querySelector('#btn-cancel-banner')?.addEventListener('click', closeModal);

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();

      if (isUploading) {
        window.showToast('Please wait for image upload to complete.', 'warning');
        return;
      }

      if (!activeImageUrl) {
        showStatus('Banner image is required. Please upload an image first.', 'error');
        window.showToast('Please upload a banner image before saving.', 'error');
        return;
      }

      const id = modalRoot.querySelector('#banner-id').value;
      const selectedRoomIds = Array.from(modalRoot.querySelectorAll('.banner-eligible-room-cb:checked')).map(cb => cb.value);
      const payload = {
        title: modalRoot.querySelector('#banner-title').value.trim(),
        image_url: activeImageUrl,
        image_public_id: activePublicId,
        sort_order: parseInt(modalRoot.querySelector('#banner-order').value) || 0,
        is_active: modalRoot.querySelector('#banner-status').value === 'true',
        offer_badge_enabled: Boolean(modalRoot.querySelector('#banner-offer-enabled')?.checked),
        offer_badge_text: (modalRoot.querySelector('#banner-offer-text')?.value || '').trim(),
        offer_badge_color: modalRoot.querySelector('#banner-offer-color')?.value || '#FF6A00',
        discount_enabled: Boolean(modalRoot.querySelector('#banner-discount-enabled')?.checked),
        discount_percentage: Math.min(90, Math.max(0, Number(modalRoot.querySelector('#banner-discount-pct')?.value) || 0)),
        eligible_room_ids: selectedRoomIds,
        offer_valid_from: modalRoot.querySelector('#banner-valid-from')?.value || null,
        offer_valid_until: modalRoot.querySelector('#banner-valid-until')?.value || null
      };

      if (activeHotel) {
        payload.hotel_id = activeHotel.id;
      }

      const ogText = saveBtn.textContent;
      saveBtn.textContent = 'Saving...';
      saveBtn.disabled = true;

      try {
        if (id) {
          await api.put(`/hotel-admin/banners/${id}`, payload);
          window.showToast('Banner updated successfully', 'success');
        } else {
          await api.post('/hotel-admin/banners', payload);
          window.showToast('Banner created successfully', 'success');
        }
        closeModal();
        loadBanners();
      } catch (err) {
        window.showToast(err.message, 'error');
        showStatus(err.message, 'error');
      } finally {
        saveBtn.textContent = ogText;
        saveBtn.disabled = false;
      }
    });
  }

  addBtn.addEventListener('click', () => openBannerModal());

  loadBanners();
}
