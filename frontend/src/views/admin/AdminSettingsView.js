import { api } from '../../services/api.js';

function getAuthUser() {
  if (api.currentUser) return api.currentUser;
  try {
    const raw = localStorage.getItem('hotelhub_current_user');
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
}

function isUserSuperAdmin() {
  const user = getAuthUser();
  if (!user || !user.role) return false;
  const role = String(user.role).trim().toLowerCase();
  return role === 'super_admin' || role === 'superadmin';
}

export async function renderAdminSettingsView(container) {
  let settings = null;
  let heroImage = null;
  let heroPublicId = null;
  let stagedImage = null;
  let stagedPublicId = null;
  let heroEnabled = true;
  let heroPosX = 50;
  let heroPosY = 50;
  let heroBgSize = 'cover';
  let heroOverlayOpacity = 0.35;
  let pendingHeroStatus = null;
  let darkHeroImage = null;
  let darkHeroPublicId = null;
  let darkStagedImage = null;
  let darkStagedPublicId = null;
  let darkHeroEnabled = true;
  let darkHeroPosX = 50;
  let darkHeroPosY = 50;
  let darkHeroBgSize = 'cover';
  let darkHeroOverlayOpacity = 0.45;
  let pendingDarkHeroStatus = null;
  let globalFoodBanners = [];
  let gfbError = null;

  async function loadData() {
    container.innerHTML = `
      <div style="text-align: center; padding: 40px;">
        <i data-lucide="loader-2" style="width: 32px; height: 32px; color: var(--color-primary); animation: spin 1s linear infinite;"></i>
        <p style="margin-top: 10px; color: var(--text-muted); font-size: 0.85rem;">Loading settings...</p>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();

    // Ensure role and user profile are fully hydrated from backend /api/auth/me
    if (api.token) {
      try {
        const freshUser = await api.getMe();
        if (freshUser) {
          api.currentUser = freshUser;
        }
      } catch (err) {
        console.warn('[AdminSettingsView] Session hydration from /api/auth/me notice:', err.message);
      }
    }

    try {
      const [res, heroRes, darkHeroRes, gfbRes] = await Promise.all([
        api.getSettings().catch(() => ({ settings: {} })),
        api.getHomeHero().catch(() => ({ image_url: null, public_id: null })),
        api.getDarkHomeHero().catch(() => ({ image_url: null, public_id: null })),
        api.getGlobalFoodBanners().catch((err) => {
          gfbError = err.message || 'Failed to load global food banners.';
          return { banners: [] };
        }),
      ]);
      settings = res.settings || {};
      if (gfbRes && gfbRes.success !== false && Array.isArray(gfbRes.banners)) {
        gfbError = null;
        globalFoodBanners = gfbRes.banners;
      } else {
        globalFoodBanners = Array.isArray(gfbRes?.banners) ? gfbRes.banners : [];
      }
      heroImage = heroRes?.image_url || heroRes?.hero_image || settings.home_hero_bg_image || null;
      heroPublicId = heroRes?.public_id || settings.home_hero_bg_public_id || null;
      stagedImage = heroImage;
      stagedPublicId = heroPublicId;
      heroEnabled = heroRes?.enabled !== undefined ? Boolean(heroRes.enabled) : (settings.home_hero_bg_enabled !== false);
      heroPosX = Number.isFinite(Number(heroRes?.position_x)) ? Number(heroRes.position_x) : (settings.home_hero_bg_position_x ?? 50);
      heroPosY = Number.isFinite(Number(heroRes?.position_y)) ? Number(heroRes.position_y) : (settings.home_hero_bg_position_y ?? 50);
      heroBgSize = (heroRes?.background_size || settings.home_hero_bg_size) === 'contain' ? 'contain' : 'cover';
      heroOverlayOpacity = Number.isFinite(Number(heroRes?.overlay_opacity)) ? Number(heroRes.overlay_opacity) : (settings.home_hero_bg_overlay_opacity ?? 0.35);
      const darkHero = darkHeroRes?.dark_hero || darkHeroRes || heroRes?.dark_hero || {};
      darkHeroImage = darkHero?.image_url || settings.home_hero_dark_bg_image || null;
      darkHeroPublicId = darkHero?.public_id || settings.home_hero_dark_bg_public_id || null;
      darkHeroEnabled = darkHero?.enabled !== undefined ? Boolean(darkHero.enabled) : (settings.home_hero_dark_bg_enabled !== false);
      darkHeroPosX = Number.isFinite(Number(darkHero?.position_x)) ? Number(darkHero.position_x) : (settings.home_hero_dark_bg_position_x ?? 50);
      darkHeroPosY = Number.isFinite(Number(darkHero?.position_y)) ? Number(darkHero.position_y) : (settings.home_hero_dark_bg_position_y ?? 50);
      darkHeroBgSize = darkHero?.background_size === 'contain' ? 'contain' : (settings.home_hero_dark_bg_size === 'contain' ? 'contain' : 'cover');
      darkHeroOverlayOpacity = Number.isFinite(Number(darkHero?.overlay_opacity)) ? Number(darkHero.overlay_opacity) : (settings.home_hero_dark_bg_overlay_opacity ?? 0.45);
      render();
    } catch (err) {
      container.innerHTML = `<div class="panel-card" style="color: var(--status-danger);">Error: ${err.message}</div>`;
    }
  }

  function render() {
    const isSuperAdmin = isUserSuperAdmin();
    const currentUser = getAuthUser();
    const userRole = currentUser?.role || 'admin';
    const activeImage = stagedImage || heroImage;
    const activeDarkImage = darkStagedImage || darkHeroImage;
    const darkPreviewSrc = activeDarkImage || '/hero-moonlit-beach.jpg';

    container.innerHTML = `
      <div style="max-width: 760px; display: flex; flex-direction: column; gap: 24px;">
        <!-- Light Mode Home Background Management Card -->
        <div class="panel-card" id="hero-settings-card">
          <div class="card-header" style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px;">
            <div class="card-title-group">
              <div style="display: flex; align-items: center; gap: 8px;">
                <h2 style="margin: 0;">Light Mode Home Background</h2>
                <span class="badge ${isSuperAdmin ? 'badge-primary' : 'badge-warning'}" style="font-size: 0.72rem; padding: 3px 8px; border-radius: 999px; text-transform: uppercase; font-weight: 600;">
                  ${isSuperAdmin ? 'Super Admin Only' : 'Restricted (Super Admin)'}
                </span>
              </div>
              <p style="margin-top: 4px; color: var(--text-muted); font-size: 0.85rem;">
                Manage the hero background image displayed behind "Find Your Perfect Stay" on the customer mobile app home screen.
              </p>
            </div>
          </div>

          ${!isSuperAdmin ? `
            <div style="background: rgba(234, 179, 8, 0.1); border: 1px solid rgba(234, 179, 8, 0.3); border-radius: var(--radius-md); padding: 12px 16px; margin-top: 12px; display: flex; align-items: center; gap: 10px; color: #b45309; font-size: 0.85rem;">
              <i data-lucide="shield-alert" style="width: 18px; height: 18px; flex-shrink: 0;"></i>
              <span>You are logged in as <strong>${userRole}</strong>. Only <strong>Super Admin</strong> can upload, replace, or remove the customer app home hero background.</span>
            </div>
          ` : `
            <div style="margin-top: 18px;">
              <input type="file" id="hero-file-input" accept="image/jpeg,image/jpg,image/png,image/webp" style="display: none;">

              <div class="upload-dropzone ${activeImage ? 'has-preview' : ''}" id="hero-dropzone">
                ${activeImage ? `
                  <div class="upload-preview-wrapper" style="position: relative; width: 100%; border-radius: var(--radius-md); overflow: hidden; height: 220px; background: #FFFBF8;">
                    <img
                      src="${activeImage}"
                      alt="Customer App Hero Background"
                      id="hero-preview-img"
                      style="width: 100%; height: 100%; object-fit: ${heroBgSize}; object-position: ${heroPosX}% ${heroPosY}%; display: ${heroEnabled ? 'block' : 'none'}; border-radius: var(--radius-md);"
                    />
                    <div
                      id="hero-preview-readability"
                      style="position: absolute; inset: 0; background: rgba(255, 248, 240, ${heroEnabled ? heroOverlayOpacity : 1}); display: flex; flex-direction: column; justify-content: center; padding: 18px; pointer-events: none;"
                    >
                      <div style="font-family: Georgia, serif; font-size: 20px; font-weight: 800; color: #1A1A2E; line-height: 1.2;">A comfortable stay.</div>
                      <div style="font-family: Georgia, serif; font-size: 20px; font-weight: 800; color: #FF6A00; line-height: 1.2;">Great local food.</div>
                    </div>
                    <div class="upload-preview-overlay" style="position: absolute; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: flex-end; justify-content: flex-end; padding: 12px; opacity: 0; transition: opacity 0.2s ease;">
                      <button type="button" class="btn btn-secondary btn-sm" id="btn-change-hero" style="color: #fff; border-color: rgba(255,255,255,0.6); background: rgba(0,0,0,0.55);">
                        <i data-lucide="camera" style="width: 14px; height: 14px;"></i> Change Photo
                      </button>
                    </div>
                  </div>
                ` : `
                  <div class="upload-dropzone-content" id="hero-empty-content">
                    <div class="upload-dropzone-icon">
                      <i data-lucide="image" style="width: 28px; height: 28px;"></i>
                    </div>
                    <div class="upload-dropzone-text" style="font-weight: 600; margin-top: 8px;">Drag & drop home hero background image here</div>
                    <div class="upload-dropzone-subtext" style="font-size: 0.78rem; color: var(--text-muted); margin-bottom: 12px;">Supports JPG, JPEG, PNG, and WebP (Max 5 MB) · Currently using default sunset beach</div>
                    <button type="button" class="upload-btn-trigger" id="btn-upload-hero-trigger">
                      <i data-lucide="upload" style="width: 14px; height: 14px;"></i> Upload Hero Image
                    </button>
                  </div>
                `}
              </div>

              <!-- Background Display & Positioning Controls -->
              <div style="margin-top: 16px; padding: 14px; border-radius: var(--radius-md); background: var(--bg-surface-secondary, #f8fafc); border: 1px solid var(--border-light, #e2e8f0); display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px;">
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600; font-size: 0.85rem;">
                  <input type="checkbox" id="hero-enabled-toggle" ${heroEnabled ? 'checked' : ''} />
                  <span>Enable Hero Background</span>
                </label>

                <div>
                  <label class="form-label" style="font-size: 0.78rem; margin-bottom: 4px; display: block;">Background Size</label>
                  <select class="form-select" id="hero-bg-size" style="width: 100%; padding: 6px 10px;">
                    <option value="cover" ${heroBgSize === 'cover' ? 'selected' : ''}>Cover (Fill Hero)</option>
                    <option value="contain" ${heroBgSize === 'contain' ? 'selected' : ''}>Contain (Fit Full Image)</option>
                  </select>
                </div>

                <div>
                  <div style="display: flex; justify-content: space-between; font-size: 0.78rem; margin-bottom: 4px;">
                    <label class="form-label" style="margin: 0;">Horizontal Position (X)</label>
                    <span id="hero-pos-x-val" style="font-weight: 600;">${heroPosX}%</span>
                  </div>
                  <input type="range" id="hero-pos-x" min="0" max="100" value="${heroPosX}" style="width: 100%;" />
                </div>

                <div>
                  <div style="display: flex; justify-content: space-between; font-size: 0.78rem; margin-bottom: 4px;">
                    <label class="form-label" style="margin: 0;">Vertical Position (Y)</label>
                    <span id="hero-pos-y-val" style="font-weight: 600;">${heroPosY}%</span>
                  </div>
                  <input type="range" id="hero-pos-y" min="0" max="100" value="${heroPosY}" style="width: 100%;" />
                </div>

                <div>
                  <div style="display: flex; justify-content: space-between; font-size: 0.78rem; margin-bottom: 4px;">
                    <label class="form-label" style="margin: 0;">Readability Overlay Opacity</label>
                    <span id="hero-overlay-opacity-val" style="font-weight: 600;">${Math.round(heroOverlayOpacity * 100)}%</span>
                  </div>
                  <input type="range" id="hero-overlay-opacity" min="0" max="1" step="0.05" value="${heroOverlayOpacity}" style="width: 100%;" />
                </div>
              </div>

              <!-- Upload Progress Bar -->
              <div class="upload-progress-container" id="hero-progress-box" style="display: none; margin-top: 12px;">
                <div class="upload-progress-info" style="display: flex; justify-content: space-between; font-size: 0.8rem; margin-bottom: 6px;">
                  <span id="hero-progress-label">Uploading to Cloudinary...</span>
                  <span id="hero-progress-percent" style="font-weight: 600;">0%</span>
                </div>
                <div class="upload-progress-bar-bg" style="width: 100%; height: 6px; background: var(--bg-surface-secondary); border-radius: 999px; overflow: hidden;">
                  <div class="upload-progress-bar-fill" id="hero-progress-fill" style="width: 0%; height: 100%; background: var(--color-primary); transition: width 0.2s ease;"></div>
                </div>
              </div>

              <!-- Status / Alert Message Container -->
              <div id="hero-status-box" style="display: none; margin-top: 12px; font-size: 0.85rem; padding: 10px 14px; border-radius: var(--radius-sm); align-items: center; gap: 8px;"></div>

              <!-- Action Buttons Toolbar below Image Preview -->
              <div class="hero-actions-toolbar" style="display: flex; justify-content: flex-end; align-items: center; gap: 12px; margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--border-light, #e2e8f0);">
                <button
                  type="button"
                  class="btn btn-outline-danger"
                  id="btn-remove-hero"
                >
                  <i data-lucide="rotate-ccw"></i> Reset to Default
                </button>
                <button
                  type="button"
                  class="btn btn-primary"
                  id="btn-submit-hero"
                >
                  <i data-lucide="save"></i> Save Changes
                </button>
              </div>
            </div>
          `}
        </div>

        <!-- Dark Mode Home Background Management Card -->
        <div class="panel-card" id="dark-hero-settings-card">
          <div class="card-header" style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px;">
            <div class="card-title-group">
              <div style="display: flex; align-items: center; gap: 8px;">
                <h2 style="margin: 0;">Dark Mode Home Background</h2>
                ${userRole === 'super_admin' ? `
                  <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 99px; background: rgba(99, 102, 241, 0.14); color: #6366f1;">
                    <i data-lucide="moon" style="width: 12px; height: 12px;"></i>
                    Dark Mode Only
                  </span>
                ` : ''}
              </div>
              <p style="margin: 4px 0 0 0;">Configure the independent moonlit beach hero background displayed when Customer App users select Dark Mode.</p>
            </div>
            ${activeDarkImage ? `
              <span class="badge badge-success" style="font-size: 11px;">Custom Moonlit Image Active</span>
            ` : `
              <span class="badge badge-neutral" style="font-size: 11px;">Default Moonlit Beach Active</span>
            `}
          </div>

          ${userRole !== 'super_admin' ? `
            <div style="padding: 16px; background: var(--bg-surface-secondary); border-radius: var(--radius-md); border: 1px solid var(--border-light); color: var(--text-muted); font-size: 13px; display: flex; align-items: center; gap: 10px;">
              <i data-lucide="lock" style="width: 16px; height: 16px; flex-shrink: 0;"></i>
              <span>Only Super Admins can modify the Dark Mode Home Hero Background.</span>
            </div>
          ` : `
            <!-- Dark Mode Dropzone / Preview Area -->
            <div id="dark-hero-dropzone" class="hero-upload-dropzone has-preview" style="position: relative; border: 2px dashed var(--border-medium); border-radius: var(--radius-lg); padding: 14px; text-align: center; cursor: pointer; transition: all 0.2s ease; background: #0f1115;">
              <input type="file" id="dark-hero-file-input" accept="image/jpeg,image/png,image/webp" style="display: none;" />
              <div style="position: relative; width: 100%; height: 220px; border-radius: var(--radius-md); overflow: hidden; box-shadow: var(--shadow-sm); background: #0f1115;">
                <img id="dark-hero-preview-img" src="${darkPreviewSrc}" alt="Dark Mode Home Hero Preview" style="width: 100%; height: 100%; object-fit: ${darkHeroBgSize}; object-position: ${darkHeroPosX}% ${darkHeroPosY}%; display: block; opacity: ${darkHeroEnabled ? '1' : '0.35'};" />
                <div id="dark-hero-preview-readability" style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(15,17,21,${darkHeroOverlayOpacity}) 0%, rgba(15,17,21,${Math.min(0.95, Number(darkHeroOverlayOpacity) + 0.12)}) 100%); pointer-events: none;"></div>
                <div style="position: absolute; left: 16px; top: 16px; text-align: left; pointer-events: none;">
                  <span style="display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #fdba74; background: rgba(15,17,21,0.72); padding: 3px 8px; border-radius: 99px; margin-bottom: 6px;">Dark Mode Preview</span>
                  <div style="font-size: 18px; font-weight: 800; color: #F9FAFB; line-height: 1.2;">A comfortable stay.<br/><span style="color: #FB923C;">Great local food.</span></div>
                </div>
                <div style="position: absolute; inset: 0; background: linear-gradient(to top, rgba(15, 17, 21, 0.72), transparent 55%); display: flex; align-items: flex-end; justify-content: space-between; padding: 14px;">
                  <span style="color: #fff; font-size: 12px; font-weight: 600;">
                    ${darkStagedImage ? 'Ready to Save (Preview)' : (darkHeroImage ? 'Currently Active Dark Mode Background' : 'Default Moonlit Bengal Beach')}
                  </span>
                  <button type="button" id="btn-change-dark-hero" class="btn btn-sm" style="background: rgba(255,255,255,0.92); color: #0f172a; font-weight: 600; border: none;">
                    <i data-lucide="refresh-cw" style="width: 13px; height: 13px;"></i>
                    Replace Image
                  </button>
                </div>
              </div>
              <div style="margin-top: 10px; font-size: 12px; color: #cbd5e1;">
                JPG, PNG, or WebP &bull; Max 5 MB &bull; Independent from Light Mode background
              </div>
            </div>

            <!-- Dark Mode Upload Progress Bar -->
            <div id="dark-hero-progress-box" style="display: none; margin-top: 14px;">
              <div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; color: var(--text-main); margin-bottom: 6px;">
                <span id="dark-hero-progress-label">Uploading Dark Mode image to Cloudinary...</span>
                <span id="dark-hero-progress-percent">0%</span>
              </div>
              <div style="width: 100%; height: 8px; background: var(--bg-surface-secondary); border-radius: 99px; overflow: hidden;">
                <div id="dark-hero-progress-fill" style="width: 0%; height: 100%; background: var(--color-primary); transition: width 0.2s ease;"></div>
              </div>
            </div>

            <!-- Dark Mode Status / Feedback Banner -->
            <div id="dark-hero-status-box" style="display: none; margin-top: 14px; padding: 10px 14px; border-radius: var(--radius-md); font-size: 13px; align-items: center; gap: 8px;"></div>

            <!-- Dark Mode Controls -->
            <div style="margin-top: 16px; padding: 14px; background: var(--bg-surface-secondary); border: 1px solid var(--border-light); border-radius: var(--radius-md); display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px;">
              <div style="display: flex; align-items: center; justify-content: space-between; grid-column: 1 / -1; padding-bottom: 8px; border-bottom: 1px solid var(--border-light);">
                <div>
                  <div style="font-size: 13px; font-weight: 600; color: var(--text-main);">Enable Dark Mode Hero Background</div>
                  <div style="font-size: 11px; color: var(--text-muted);">When disabled, Dark Mode falls back to the solid dark navy surface.</div>
                </div>
                <label style="display: inline-flex; align-items: center; gap: 8px; cursor: pointer;">
                  <input type="checkbox" id="dark-hero-enabled-toggle" ${darkHeroEnabled ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: #6366f1;" />
                  <span style="font-size: 12px; font-weight: 600;">${darkHeroEnabled ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>
              <div>
                <label class="form-label" style="font-size: 12px;">Background Size</label>
                <select id="dark-hero-bg-size" class="form-select">
                  <option value="cover" ${darkHeroBgSize === 'cover' ? 'selected' : ''}>Cover (Fill Hero)</option>
                  <option value="contain" ${darkHeroBgSize === 'contain' ? 'selected' : ''}>Contain (Full Image)</option>
                </select>
              </div>
              <div>
                <label class="form-label" style="font-size: 12px;">Position X: <span id="dark-hero-pos-x-val">${darkHeroPosX}%</span></label>
                <input type="range" id="dark-hero-pos-x" min="0" max="100" value="${darkHeroPosX}" style="width: 100%; accent-color: #6366f1;" />
              </div>
              <div>
                <label class="form-label" style="font-size: 12px;">Position Y: <span id="dark-hero-pos-y-val">${darkHeroPosY}%</span></label>
                <input type="range" id="dark-hero-pos-y" min="0" max="100" value="${darkHeroPosY}" style="width: 100%; accent-color: #6366f1;" />
              </div>
              <div>
                <label class="form-label" style="font-size: 12px;">Dark Overlay Opacity: <span id="dark-hero-overlay-opacity-val">${darkHeroOverlayOpacity}</span></label>
                <input type="range" id="dark-hero-overlay-opacity" min="0" max="0.85" step="0.05" value="${darkHeroOverlayOpacity}" style="width: 100%; accent-color: #6366f1;" />
              </div>
            </div>

            <!-- Dark Mode Action Buttons -->
            <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; flex-wrap: wrap;">
              <button type="button" id="btn-remove-dark-hero" class="btn btn-secondary" ${(!activeDarkImage && darkHeroEnabled && darkHeroPosX === 50 && darkHeroPosY === 50 && darkHeroBgSize === 'cover' && Number(darkHeroOverlayOpacity) === 0.45) ? 'disabled' : ''} style="color: #dc2626; border-color: rgba(220, 38, 38, 0.25);">
                <i data-lucide="rotate-ccw" style="width: 14px; height: 14px;"></i>
                Reset to Default Moon Image
              </button>
              <button type="button" id="btn-submit-dark-hero" class="btn btn-primary">
                <i data-lucide="check" style="width: 14px; height: 14px;"></i>
                Save Dark Mode Changes
              </button>
            </div>
          `}
        </div>

        <!-- Global Food Section Banners -->
        <div class="panel-card" id="global-food-banners-card" style="margin-bottom: 24px;">
          <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <div class="card-title-group">
              <h2>Global Food Section Banners</h2>
              <p>Manage promotional banners displayed in the Customer App Home → Food section across all hotels</p>
            </div>
            <button type="button" id="btn-add-global-food-banner" class="btn btn-primary" style="display: flex; align-items: center; gap: 6px;">
              <i data-lucide="plus"></i> Add Food Banner
            </button>
          </div>
          <div id="global-food-banners-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; margin-top: 12px;">
            ${gfbError ? `
              <div style="grid-column: 1 / -1; padding: 16px; border-radius: 10px; background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.25); color: #dc2626; display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                <span>${gfbError}</span>
                <button type="button" id="btn-retry-gfb" class="btn btn-sm btn-secondary">Retry</button>
              </div>
            ` : globalFoodBanners.length === 0 ? `
              <div style="grid-column: 1 / -1; text-align: center; padding: 28px; color: #64748b; border: 1px dashed #cbd5e1; border-radius: 12px;">
                No global food banners yet. Click "Add Food Banner" to publish one.
              </div>
            ` : globalFoodBanners.map((b) => `
              <div style="border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #fff; display: flex; flex-direction: column;">
                <div style="position: relative; height: 120px; background: #f1f5f9;">
                  <img src="${b.image}" alt="${b.title || 'Global Food Banner'}" style="width: 100%; height: 100%; object-fit: cover;" />
                  <!-- Offer badge card preview commented out (preserved for future restore)
                  ${b.offerText ? `<span style="position: absolute; top: 8px; left: 8px; background: #FF6A00; color: #fff; font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px;">${b.offerText}</span>` : ''}
                  -->
                  <span style="position: absolute; top: 8px; right: 8px; background: ${b.isActive !== false ? '#dcfce7' : '#fef3c7'}; color: ${b.isActive !== false ? '#166534' : '#92400e'}; font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px;">
                    ${b.isActive !== false ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <div style="padding: 10px; display: flex; flex-direction: column; gap: 4px; flex: 1;">
                  <div style="font-weight: 700; font-size: 14px; color: #0f172a;">${b.title || 'Untitled Banner'}</div>
                  ${b.subtitle ? `<div style="font-size: 12px; color: #64748b;">${b.subtitle}</div>` : ''}
                  <div style="font-size: 11px; color: #64748b;">Order: ${b.displayOrder ?? 0}${b.ctaLabel ? ` · CTA: "${b.ctaLabel}"` : ''}</div>
                  <div style="display: flex; gap: 6px; margin-top: 8px;">
                    <button type="button" class="btn btn-sm btn-secondary btn-edit-gfb" data-id="${b.id}" style="flex: 1;">Edit</button>
                    <button type="button" class="btn btn-sm btn-secondary btn-toggle-gfb" data-id="${b.id}">${b.isActive !== false ? 'Disable' : 'Enable'}</button>
                    <button type="button" class="btn btn-sm btn-danger btn-delete-gfb" data-id="${b.id}">Delete</button>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
          <div id="gfb-modal-root"></div>
        </div>

        <!-- Platform & App Configurations Form -->
        <div class="panel-card">
          <div class="card-header">
            <div class="card-title-group">
              <h2>Platform & App Configurations</h2>
              <p>Global operating parameters for Customer Mobile App & Hotel Owner Panel</p>
            </div>
          </div>

          <form id="settings-form">
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">Customer App Mode</label>
                <select class="form-select" id="setting-app-mode">
                  <option value="live" ${settings.app_mode === 'live' ? 'selected' : ''}>🟢 Live (Customer Bookings Enabled)</option>
                  <option value="maintenance" ${settings.app_mode === 'maintenance' ? 'selected' : ''}>🔴 Maintenance Mode (App Locked)</option>
                </select>
              </div>

              <div class="form-group">
                <label class="form-label">Payment Gateway Mode</label>
                <select class="form-select" id="setting-payment-mode">
                  <option value="production" ${settings.payment_mode === 'production' ? 'selected' : ''}>⚡ Production (Live Gateway)</option>
                  <option value="test" ${settings.payment_mode === 'test' ? 'selected' : ''}>🧪 Sandbox / Test Mode</option>
                </select>
              </div>
            </div>

            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">Default Platform Commission Take-Rate (%)</label>
                <input type="number" class="form-input" id="setting-commission-rate" value="${settings.commission_rate ?? 15}" min="1" max="50">
              </div>

              <div class="form-group">
                <label class="form-label">Standard Cancellation Processing Fee (%)</label>
                <input type="number" class="form-input" id="setting-cancel-fee" value="${settings.cancel_fee_pct ?? 10}" min="0" max="50">
              </div>
            </div>

            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">Helpdesk Support Email</label>
                <input type="email" class="form-input" id="setting-support-email" value="${settings.support_email || 'support@hotelhub.com'}">
              </div>

              <div class="form-group">
                <label class="form-label">Helpdesk Support Phone</label>
                <input type="text" class="form-input" id="setting-support-phone" value="${settings.support_phone || '+91 1800 200 8899'}">
              </div>
            </div>

            <div style="display: flex; justify-content: flex-end; margin-top: 14px;">
              <button type="submit" class="btn btn-primary" id="btn-save-settings">
                <i data-lucide="save"></i> Save Platform Configurations
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    bindEvents();
    if (isSuperAdmin) {
      bindHeroEvents();
      bindDarkHeroEvents();
      if (pendingHeroStatus) {
        const { msg, type } = pendingHeroStatus;
        pendingHeroStatus = null;
        const box = container.querySelector('#hero-status-box');
        if (box) {
          box.style.display = 'flex';
          box.style.background = type === 'error' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(34, 197, 94, 0.1)';
          box.style.color = type === 'error' ? '#dc2626' : '#16a34a';
          box.style.border = type === 'error' ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid rgba(34, 197, 94, 0.25)';
          box.innerHTML = `<i data-lucide="${type === 'error' ? 'alert-triangle' : 'check-circle-2'}" style="width: 15px; height: 15px; flex-shrink: 0;"></i><span>${msg}</span>`;
        }
      }
      if (pendingDarkHeroStatus) {
        const { msg, type } = pendingDarkHeroStatus;
        pendingDarkHeroStatus = null;
        const box = container.querySelector('#dark-hero-status-box');
        if (box) {
          box.style.display = 'flex';
          box.style.background = type === 'error' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(34, 197, 94, 0.1)';
          box.style.color = type === 'error' ? '#dc2626' : '#16a34a';
          box.style.border = type === 'error' ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid rgba(34, 197, 94, 0.25)';
          box.innerHTML = `<i data-lucide="${type === 'error' ? 'alert-triangle' : 'check-circle-2'}" style="width: 15px; height: 15px; flex-shrink: 0;"></i><span>${msg}</span>`;
        }
      }
    }
    if (window.lucide) window.lucide.createIcons();
  }

  function bindHeroEvents() {
    const fileInput = container.querySelector('#hero-file-input');
    const dropzone = container.querySelector('#hero-dropzone');
    const progressBox = container.querySelector('#hero-progress-box');
    const progressFill = container.querySelector('#hero-progress-fill');
    const progressPercent = container.querySelector('#hero-progress-percent');
    const progressLabel = container.querySelector('#hero-progress-label');
    const statusBox = container.querySelector('#hero-status-box');
    const removeBtn = container.querySelector('#btn-remove-hero');
    const submitBtn = container.querySelector('#btn-submit-hero');

    function showStatus(msg, type = 'info') {
      if (!statusBox) return;
      statusBox.style.display = 'flex';
      if (type === 'error') {
        statusBox.style.background = 'rgba(239, 68, 68, 0.1)';
        statusBox.style.color = '#dc2626';
        statusBox.style.border = '1px solid rgba(239, 68, 68, 0.25)';
      } else if (type === 'success') {
        statusBox.style.background = 'rgba(34, 197, 94, 0.1)';
        statusBox.style.color = '#16a34a';
        statusBox.style.border = '1px solid rgba(34, 197, 94, 0.25)';
      } else {
        statusBox.style.background = 'var(--bg-surface-secondary)';
        statusBox.style.color = 'var(--text-main)';
        statusBox.style.border = '1px solid var(--border-light)';
      }
      statusBox.innerHTML = `
        <i data-lucide="${type === 'error' ? 'alert-triangle' : (type === 'success' ? 'check-circle-2' : 'info')}" style="width: 15px; height: 15px; flex-shrink: 0;"></i>
        <span>${msg}</span>
      `;
      if (window.lucide) window.lucide.createIcons();
    }

    function clearStatus() {
      if (statusBox) {
        statusBox.style.display = 'none';
        statusBox.innerHTML = '';
      }
    }

    // Trigger browse button
    const triggerBtn = dropzone?.querySelector('#btn-upload-hero-trigger');
    if (triggerBtn) {
      triggerBtn.onclick = (e) => {
        e.stopPropagation();
        fileInput?.click();
      };
    }

    // Change photo button
    const changeBtn = dropzone?.querySelector('#btn-change-hero');
    if (changeBtn) {
      changeBtn.onclick = (e) => {
        e.stopPropagation();
        fileInput?.click();
      };
    }

    // Live-sync hero preview controls
    const enabledToggle = container.querySelector('#hero-enabled-toggle');
    const bgSizeSelect = container.querySelector('#hero-bg-size');
    const posXInput = container.querySelector('#hero-pos-x');
    const posYInput = container.querySelector('#hero-pos-y');
    const opacityInput = container.querySelector('#hero-overlay-opacity');

    function syncHeroPreview() {
      const previewImg = container.querySelector('#hero-preview-img');
      const previewReadability = container.querySelector('#hero-preview-readability');
      const posXVal = container.querySelector('#hero-pos-x-val');
      const posYVal = container.querySelector('#hero-pos-y-val');
      const opacityVal = container.querySelector('#hero-overlay-opacity-val');

      if (posXVal) posXVal.textContent = `${heroPosX}%`;
      if (posYVal) posYVal.textContent = `${heroPosY}%`;
      if (opacityVal) opacityVal.textContent = `${Math.round(heroOverlayOpacity * 100)}%`;

      if (previewImg) {
        previewImg.style.display = heroEnabled ? 'block' : 'none';
        previewImg.style.objectFit = heroBgSize;
        previewImg.style.objectPosition = `${heroPosX}% ${heroPosY}%`;
      }
      if (previewReadability) {
        previewReadability.style.background = `rgba(255, 248, 240, ${heroEnabled ? heroOverlayOpacity : 1})`;
      }
    }

    enabledToggle?.addEventListener('change', (e) => {
      heroEnabled = Boolean(e.target.checked);
      syncHeroPreview();
    });
    bgSizeSelect?.addEventListener('change', (e) => {
      heroBgSize = e.target.value === 'contain' ? 'contain' : 'cover';
      syncHeroPreview();
    });
    posXInput?.addEventListener('input', (e) => {
      heroPosX = Number(e.target.value) || 0;
      syncHeroPreview();
    });
    posYInput?.addEventListener('input', (e) => {
      heroPosY = Number(e.target.value) || 0;
      syncHeroPreview();
    });
    opacityInput?.addEventListener('input', (e) => {
      heroOverlayOpacity = Number(e.target.value) || 0;
      syncHeroPreview();
    });

    // Reset to Default action handler
    async function handleRemove(e) {
      if (e) e.stopPropagation();
      if (!confirm('Reset the customer app home hero background to the default sunset beach?')) {
        return;
      }

      if (removeBtn) {
        removeBtn.disabled = true;
        removeBtn.innerHTML = `<i data-lucide="loader-2" style="width: 14px; height: 14px; animation: spin 1s linear infinite;"></i> Resetting...`;
      }
      if (submitBtn) submitBtn.disabled = true;
      if (window.lucide) window.lucide.createIcons();

      try {
        await api.removeHomeHero();
        heroImage = null;
        heroPublicId = null;
        stagedImage = null;
        stagedPublicId = null;
        heroEnabled = true;
        heroPosX = 50;
        heroPosY = 50;
        heroBgSize = 'cover';
        heroOverlayOpacity = 0.35;

        window.showToast?.('Hero background reset to default.', 'success');
        render();
        showStatus('Home hero background reset to default successfully.', 'success');
      } catch (err) {
        console.error('Failed to reset hero image:', err);
        showStatus(err.message || 'Failed to reset hero image. Please try again.', 'error');
        window.showToast?.(err.message || 'Failed to reset hero image.', 'error');
        if (removeBtn) {
          removeBtn.disabled = false;
          removeBtn.innerHTML = `<i data-lucide="rotate-ccw"></i> Reset to Default`;
        }
        if (submitBtn) submitBtn.disabled = false;
        if (window.lucide) window.lucide.createIcons();
      }
    }

    // Submit / Save Changes action handler
    async function handleSubmit(e) {
      if (e) e.stopPropagation();
      const activeUrl = stagedImage || heroImage || null;
      const activePublicId = stagedPublicId || heroPublicId || null;

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<i data-lucide="loader-2" style="width: 14px; height: 14px; animation: spin 1s linear infinite;"></i> Saving...`;
      }
      if (removeBtn) removeBtn.disabled = true;
      if (window.lucide) window.lucide.createIcons();

      try {
        const res = await api.updateHomeHero({
          image_url: activeUrl,
          public_id: activePublicId,
          enabled: heroEnabled,
          position_x: heroPosX,
          position_y: heroPosY,
          background_size: heroBgSize,
          overlay_opacity: heroOverlayOpacity
        });
        heroImage = res.image_url ?? activeUrl;
        heroPublicId = res.public_id ?? activePublicId;
        stagedImage = heroImage;
        stagedPublicId = heroPublicId;

        showStatus('Customer app home hero background settings saved and active!', 'success');
        window.showToast?.('Hero background updated successfully.', 'success');

        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<i data-lucide="check"></i> Saved`;
        }
        if (removeBtn) removeBtn.disabled = false;
        if (window.lucide) window.lucide.createIcons();

        setTimeout(() => {
          if (submitBtn) {
            submitBtn.innerHTML = `<i data-lucide="save"></i> Save Changes`;
            if (window.lucide) window.lucide.createIcons();
          }
        }, 2200);
      } catch (err) {
        console.error('Failed to submit hero settings:', err);
        showStatus(err.message || 'Failed to save home hero background settings.', 'error');
        window.showToast?.(err.message || 'Failed to save hero background.', 'error');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<i data-lucide="save"></i> Save Changes`;
        }
        if (removeBtn) removeBtn.disabled = false;
        if (window.lucide) window.lucide.createIcons();
      }
    }

    if (removeBtn) {
      removeBtn.onclick = handleRemove;
    }

    if (submitBtn) {
      submitBtn.onclick = handleSubmit;
    }

    // Dropzone click
    if (dropzone) {
      dropzone.onclick = () => {
        if (!dropzone.classList.contains('has-preview') && fileInput) {
          fileInput.click();
        }
      };

      // Drag and drop
      dropzone.ondragover = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('drag-over');
      };

      dropzone.ondragleave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-over');
      };

      dropzone.ondrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-over');
        if (e.dataTransfer?.files?.length) {
          handleFileSelection(e.dataTransfer.files[0]);
        }
      };
    }

    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) {
        handleFileSelection(e.target.files[0]);
      }
    });

    async function handleFileSelection(file) {
      if (!file) return;

      const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      const fileExt = file.name ? file.name.split('.').pop().toLowerCase() : '';
      const validExtensions = ['jpg', 'jpeg', 'png', 'webp'];
      const isMimeValid = allowedMimes.includes((file.type || '').toLowerCase());
      const isExtValid = validExtensions.includes(fileExt);

      if (!isMimeValid && !isExtValid) {
        showStatus('Invalid file format. Please upload a JPG, JPEG, PNG, or WebP image.', 'error');
        return;
      }

      const maxSize = 5 * 1024 * 1024;
      if (file.size > maxSize) {
        showStatus(`File size exceeds 5 MB limit (${(file.size / (1024 * 1024)).toFixed(2)} MB). Please select a smaller file.`, 'error');
        return;
      }

      clearStatus();
      const previousStaged = stagedImage;
      let localPreviewUrl = null;
      try {
        localPreviewUrl = URL.createObjectURL(file);
        stagedImage = localPreviewUrl;
        render();
      } catch (_) {}

      const activeProgressBox = container.querySelector('#hero-progress-box');
      const activeProgressFill = container.querySelector('#hero-progress-fill');
      const activeProgressPercent = container.querySelector('#hero-progress-percent');
      const activeProgressLabel = container.querySelector('#hero-progress-label');
      if (activeProgressBox) activeProgressBox.style.display = 'block';
      if (activeProgressFill) activeProgressFill.style.width = '5%';
      if (activeProgressPercent) activeProgressPercent.textContent = '5%';
      if (activeProgressLabel) activeProgressLabel.textContent = `Uploading ${file.name} to Cloudinary...`;

      try {
        const uploadResult = await api.uploadHeroImage(file, (percent) => {
          const fill = container.querySelector('#hero-progress-fill');
          const pct = container.querySelector('#hero-progress-percent');
          if (fill) fill.style.width = `${percent}%`;
          if (pct) pct.textContent = `${percent}%`;
        });

        const remoteUrl = uploadResult.secure_url || uploadResult.url;
        if (!remoteUrl) {
          throw new Error('Cloudinary upload succeeded but no image URL was returned.');
        }

        stagedImage = remoteUrl;
        stagedPublicId = uploadResult.public_id || null;
        heroImage = remoteUrl;
        heroPublicId = stagedPublicId;

        window.showToast?.('Image uploaded to Cloudinary. Click Save Changes to confirm.', 'info');
        pendingHeroStatus = {
          msg: 'Image uploaded to Cloudinary successfully! Preview updated — click "Save Changes" to confirm.',
          type: 'success'
        };
        render();
      } catch (err) {
        console.error('Hero background upload failed:', err);
        stagedImage = previousStaged;
        pendingHeroStatus = {
          msg: err.message || 'Hero background upload failed. Please verify Cloudinary configuration.',
          type: 'error'
        };
        render();
      } finally {
        if (localPreviewUrl) {
          try { URL.revokeObjectURL(localPreviewUrl); } catch (_) {}
        }
        const finalProgressBox = container.querySelector('#hero-progress-box');
        if (finalProgressBox) finalProgressBox.style.display = 'none';
        const finalInput = container.querySelector('#hero-file-input');
        if (finalInput) finalInput.value = '';
      }
    }
  }

  function bindDarkHeroEvents() {
    const fileInput = container.querySelector('#dark-hero-file-input');
    const dropzone = container.querySelector('#dark-hero-dropzone');
    const statusBox = container.querySelector('#dark-hero-status-box');
    const removeBtn = container.querySelector('#btn-remove-dark-hero');
    const submitBtn = container.querySelector('#btn-submit-dark-hero');

    function showDarkStatus(msg, type = 'info') {
      if (!statusBox) return;
      statusBox.style.display = 'flex';
      if (type === 'error') {
        statusBox.style.background = 'rgba(239, 68, 68, 0.1)';
        statusBox.style.color = '#dc2626';
        statusBox.style.border = '1px solid rgba(239, 68, 68, 0.25)';
      } else if (type === 'success') {
        statusBox.style.background = 'rgba(34, 197, 94, 0.1)';
        statusBox.style.color = '#16a34a';
        statusBox.style.border = '1px solid rgba(34, 197, 94, 0.25)';
      } else {
        statusBox.style.background = 'var(--bg-surface-secondary)';
        statusBox.style.color = 'var(--text-main)';
        statusBox.style.border = '1px solid var(--border-light)';
      }
      statusBox.innerHTML = `
        <i data-lucide="${type === 'error' ? 'alert-triangle' : (type === 'success' ? 'check-circle-2' : 'info')}" style="width: 15px; height: 15px; flex-shrink: 0;"></i>
        <span>${msg}</span>
      `;
      if (window.lucide) window.lucide.createIcons();
    }

    const changeBtn = dropzone?.querySelector('#btn-change-dark-hero');
    if (changeBtn) {
      changeBtn.onclick = (e) => {
        e.stopPropagation();
        fileInput?.click();
      };
    }

    const enabledToggle = container.querySelector('#dark-hero-enabled-toggle');
    const bgSizeSelect = container.querySelector('#dark-hero-bg-size');
    const posXInput = container.querySelector('#dark-hero-pos-x');
    const posYInput = container.querySelector('#dark-hero-pos-y');
    const opacityInput = container.querySelector('#dark-hero-overlay-opacity');

    function syncDarkPreview() {
      const previewImg = container.querySelector('#dark-hero-preview-img');
      const previewReadability = container.querySelector('#dark-hero-preview-readability');
      const posXVal = container.querySelector('#dark-hero-pos-x-val');
      const posYVal = container.querySelector('#dark-hero-pos-y-val');
      const opacityVal = container.querySelector('#dark-hero-overlay-opacity-val');

      if (posXVal) posXVal.textContent = `${darkHeroPosX}%`;
      if (posYVal) posYVal.textContent = `${darkHeroPosY}%`;
      if (opacityVal) opacityVal.textContent = `${darkHeroOverlayOpacity}`;

      if (previewImg) {
        previewImg.style.objectFit = darkHeroBgSize;
        previewImg.style.objectPosition = `${darkHeroPosX}% ${darkHeroPosY}%`;
        previewImg.style.opacity = darkHeroEnabled ? '1' : '0.35';
      }
      if (previewReadability) {
        previewReadability.style.background = `linear-gradient(180deg, rgba(15,17,21,${darkHeroOverlayOpacity}) 0%, rgba(15,17,21,${Math.min(0.95, Number(darkHeroOverlayOpacity) + 0.12)}) 100%)`;
      }
    }

    enabledToggle?.addEventListener('change', (e) => {
      darkHeroEnabled = e.target.checked;
      syncDarkPreview();
    });
    bgSizeSelect?.addEventListener('change', (e) => {
      darkHeroBgSize = e.target.value === 'contain' ? 'contain' : 'cover';
      syncDarkPreview();
    });
    posXInput?.addEventListener('input', (e) => {
      darkHeroPosX = Number(e.target.value);
      syncDarkPreview();
    });
    posYInput?.addEventListener('input', (e) => {
      darkHeroPosY = Number(e.target.value);
      syncDarkPreview();
    });
    opacityInput?.addEventListener('input', (e) => {
      darkHeroOverlayOpacity = Number(e.target.value);
      syncDarkPreview();
    });

    async function handleDarkSubmit() {
      const targetImage = darkStagedImage || darkHeroImage;
      const targetPublicId = darkStagedPublicId || darkHeroPublicId;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = 'Saving Dark Mode Settings...';
      }
      try {
        await api.updateDarkHomeHero({
          image_url: targetImage || null,
          public_id: targetPublicId || null,
          enabled: darkHeroEnabled,
          position_x: darkHeroPosX,
          position_y: darkHeroPosY,
          background_size: darkHeroBgSize,
          overlay_opacity: darkHeroOverlayOpacity
        });
        darkHeroImage = targetImage || null;
        darkHeroPublicId = targetPublicId || null;
        darkStagedImage = null;
        darkStagedPublicId = null;
        window.showToast?.('Dark Mode home background saved!', 'success');
        pendingDarkHeroStatus = {
          msg: 'Dark Mode home background saved! Customer App Dark Mode will reflect this update.',
          type: 'success'
        };
        render();
      } catch (err) {
        showDarkStatus(err.message || 'Failed to save Dark Mode background.', 'error');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i data-lucide="check" style="width: 14px; height: 14px;"></i> Save Dark Mode Changes';
          if (window.lucide) window.lucide.createIcons();
        }
      }
    }

    async function handleDarkRemove() {
      if (!confirm('Reset the Dark Mode Home Background back to the default moonlit Bengal beach image?')) return;
      if (removeBtn) {
        removeBtn.disabled = true;
        removeBtn.innerHTML = 'Resetting...';
      }
      try {
        await api.removeDarkHomeHero();
        darkHeroImage = null;
        darkHeroPublicId = null;
        darkStagedImage = null;
        darkStagedPublicId = null;
        darkHeroEnabled = true;
        darkHeroPosX = 50;
        darkHeroPosY = 50;
        darkHeroBgSize = 'cover';
        darkHeroOverlayOpacity = 0.45;
        window.showToast?.('Dark Mode home background reset to default moon image.', 'success');
        pendingDarkHeroStatus = {
          msg: 'Dark Mode home background reset to default moonlit beach.',
          type: 'success'
        };
        render();
      } catch (err) {
        showDarkStatus(err.message || 'Failed to reset Dark Mode background.', 'error');
        if (removeBtn) {
          removeBtn.disabled = false;
          removeBtn.innerHTML = '<i data-lucide="rotate-ccw" style="width: 14px; height: 14px;"></i> Reset to Default Moon Image';
          if (window.lucide) window.lucide.createIcons();
        }
      }
    }

    if (removeBtn) removeBtn.onclick = handleDarkRemove;
    if (submitBtn) submitBtn.onclick = handleDarkSubmit;

    if (dropzone) {
      dropzone.onclick = () => {
        if (fileInput) fileInput.click();
      };
      dropzone.ondragover = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('drag-over');
      };
      dropzone.ondragleave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-over');
      };
      dropzone.ondrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-over');
        if (e.dataTransfer?.files?.length) {
          handleDarkFileSelection(e.dataTransfer.files[0]);
        }
      };
    }

    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) {
        handleDarkFileSelection(e.target.files[0]);
      }
    });

    async function handleDarkFileSelection(file) {
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
      if (!allowedTypes.includes(file.type)) {
        showDarkStatus('Unsupported file type. Please choose a JPG, PNG, or WebP image.', 'error');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showDarkStatus('Image size exceeds the 5 MB limit.', 'error');
        return;
      }

      const previousStaged = darkStagedImage;
      let localPreviewUrl = null;
      try {
        localPreviewUrl = URL.createObjectURL(file);
        const previewImg = container.querySelector('#dark-hero-preview-img');
        if (previewImg) previewImg.src = localPreviewUrl;
      } catch (_) {}

      const activeProgressBox = container.querySelector('#dark-hero-progress-box');
      const activeProgressFill = container.querySelector('#dark-hero-progress-fill');
      const activeProgressPercent = container.querySelector('#dark-hero-progress-percent');
      const activeProgressLabel = container.querySelector('#dark-hero-progress-label');
      if (activeProgressBox) activeProgressBox.style.display = 'block';
      if (activeProgressFill) activeProgressFill.style.width = '5%';
      if (activeProgressPercent) activeProgressPercent.textContent = '5%';
      if (activeProgressLabel) activeProgressLabel.textContent = `Uploading ${file.name} to Cloudinary...`;

      try {
        const uploadResult = await api.uploadHeroImage(file, (percent) => {
          const fill = container.querySelector('#dark-hero-progress-fill');
          const pct = container.querySelector('#dark-hero-progress-percent');
          if (fill) fill.style.width = `${percent}%`;
          if (pct) pct.textContent = `${percent}%`;
        });

        const remoteUrl = uploadResult.secure_url || uploadResult.url;
        if (!remoteUrl) {
          throw new Error('Cloudinary upload succeeded but no image URL was returned.');
        }

        darkStagedImage = remoteUrl;
        darkStagedPublicId = uploadResult.public_id || null;
        darkHeroImage = remoteUrl;
        darkHeroPublicId = darkStagedPublicId;

        window.showToast?.('Dark Mode image uploaded to Cloudinary. Click Save Dark Mode Changes to confirm.', 'info');
        pendingDarkHeroStatus = {
          msg: 'Dark Mode image uploaded to Cloudinary! Preview updated — click "Save Dark Mode Changes" to confirm.',
          type: 'success'
        };
        render();
      } catch (err) {
        console.error('Dark Mode hero upload failed:', err);
        darkStagedImage = previousStaged;
        pendingDarkHeroStatus = {
          msg: err.message || 'Dark Mode hero upload failed.',
          type: 'error'
        };
        render();
      } finally {
        if (localPreviewUrl) {
          try { URL.revokeObjectURL(localPreviewUrl); } catch (_) {}
        }
        const finalProgressBox = container.querySelector('#dark-hero-progress-box');
        if (finalProgressBox) finalProgressBox.style.display = 'none';
        const finalInput = container.querySelector('#dark-hero-file-input');
        if (finalInput) finalInput.value = '';
      }
    }
  }

  function bindEvents() {
    const gfbModalRoot = container.querySelector('#gfb-modal-root');

    function openGlobalFoodBannerModal(existing = null) {
      if (!gfbModalRoot) return;
      const isEdit = Boolean(existing);
      let imageUrl = existing?.image || '';
      let publicId = existing?.imagePublicId || null;
      let uploading = false;

      gfbModalRoot.innerHTML = `
        <div style="position: fixed; inset: 0; background: rgba(15,23,42,0.55); display: flex; align-items: center; justify-content: center; z-index: 9999; padding: 16px;">
          <div class="panel-card" style="width: 100%; max-width: 520px; max-height: 90vh; overflow-y: auto;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center;">
              <h3 style="margin: 0;">${isEdit ? 'Edit Global Food Banner' : 'Add Global Food Banner'}</h3>
              <button type="button" id="close-gfb-modal" class="btn btn-sm btn-secondary">✕</button>
            </div>
            <form id="gfb-form" style="display: grid; gap: 12px; margin-top: 12px;">
              <div>
                <label class="form-label">Banner Image (Cloudinary Upload or URL) *</label>
                <div style="display: flex; gap: 8px; align-items: center;">
                  <input type="url" name="image" id="gfb-img-input" class="form-input" placeholder="https://..." value="${imageUrl}" style="flex: 1;" />
                  <label class="btn btn-secondary" style="cursor: pointer; margin: 0; display: inline-flex; align-items: center; gap: 6px;">
                    <i data-lucide="upload" style="width: 14px; height: 14px;"></i> Upload
                    <input type="file" id="gfb-file-input" accept="image/png,image/jpeg,image/webp" style="display: none;" />
                  </label>
                </div>
                <div id="gfb-progress-box" style="display: none; margin-top: 8px;">
                  <div style="display: flex; justify-content: space-between; font-size: 12px; color: #475569; margin-bottom: 4px;">
                    <span>Uploading to Cloudinary...</span>
                    <span id="gfb-progress-percent">0%</span>
                  </div>
                  <div style="height: 6px; background: #e2e8f0; border-radius: 999px; overflow: hidden;">
                    <div id="gfb-progress-fill" style="width: 0%; height: 100%; background: #FF6A00; transition: width 0.2s;"></div>
                  </div>
                </div>
                <div id="gfb-upload-status" style="font-size: 12px; color: #64748b; margin-top: 4px;"></div>
              </div>
              <div>
                <label class="form-label">Live Banner Preview</label>
                <div id="gfb-preview-card" style="position: relative; height: 128px; border-radius: 12px; overflow: hidden; background: #0f172a; border: 1px solid #e2e8f0;">
                  <img id="gfb-preview-img" src="${imageUrl}" alt="Banner Preview" style="width: 100%; height: 100%; object-fit: cover; display: ${imageUrl ? 'block' : 'none'};" />
                  <div style="position: absolute; inset: 0; background: linear-gradient(90deg, rgba(15,23,42,0.75) 0%, rgba(15,23,42,0.2) 100%); padding: 12px; display: flex; flex-direction: column; justify-content: space-between;">
                    <!-- Live Offer Badge preview commented out (preserved for future restore)
                    <span id="gfb-preview-offer" style="align-self: flex-start; background: #FF6A00; color: #fff; font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 999px; display: ${existing?.offerText ? 'inline-block' : 'none'};">${existing?.offerText || ''}</span>
                    -->
                    <div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; margin-top: auto;">
                      <div>
                        <div id="gfb-preview-title" style="color: #fff; font-weight: 800; font-size: 15px;">${existing?.title || 'Banner Title'}</div>
                        <div id="gfb-preview-sub" style="color: #e2e8f0; font-size: 12px;">${existing?.subtitle || ''}</div>
                      </div>
                      <span id="gfb-preview-cta" style="background: #FF6A00; color: #fff; font-size: 11px; font-weight: 700; padding: 5px 10px; border-radius: 8px; display: ${existing?.ctaLabel ? 'inline-block' : 'none'};">${existing?.ctaLabel || ''}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div style="display: grid; grid-template-columns: 1fr; gap: 10px;">
                <div>
                  <label class="form-label">Title</label>
                  <input type="text" name="title" id="gfb-title-input" class="form-input" value="${existing?.title || ''}" placeholder="Weekend Feast" />
                </div>
                <!-- Offer Badge input commented out (preserved for future restore)
                <div>
                  <label class="form-label">Offer Badge</label>
                  <input type="text" name="offerText" id="gfb-offer-input" class="form-input" value="${existing?.offerText || ''}" placeholder="20% OFF" />
                </div>
                -->
              </div>
              <div>
                <label class="form-label">Subtitle</label>
                <input type="text" name="subtitle" id="gfb-sub-input" class="form-input" value="${existing?.subtitle || ''}" placeholder="Explore dishes across all hotels" />
              </div>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                <div>
                  <label class="form-label">CTA Label</label>
                  <input type="text" name="ctaLabel" id="gfb-cta-input" class="form-input" value="${existing?.ctaLabel || ''}" placeholder="Order Now" />
                </div>
                <div>
                  <label class="form-label">Display Order</label>
                  <input type="number" name="displayOrder" class="form-input" value="${existing?.displayOrder ?? 0}" />
                </div>
              </div>
              <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
                <input type="checkbox" name="isActive" ${existing?.isActive !== false ? 'checked' : ''} />
                <span>Active (Published in Customer App)</span>
              </label>
              <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px;">
                <button type="button" id="cancel-gfb-modal" class="btn btn-secondary">Cancel</button>
                <button type="submit" id="gfb-submit-btn" class="btn btn-primary">${isEdit ? 'Save Banner' : 'Publish Banner'}</button>
              </div>
            </form>
          </div>
        </div>
      `;

      if (window.lucide) window.lucide.createIcons();

      const close = () => { gfbModalRoot.innerHTML = ''; };
      gfbModalRoot.querySelector('#close-gfb-modal').addEventListener('click', close);
      gfbModalRoot.querySelector('#cancel-gfb-modal').addEventListener('click', close);

      const imgInput = gfbModalRoot.querySelector('#gfb-img-input');
      const previewImg = gfbModalRoot.querySelector('#gfb-preview-img');
      const titleInput = gfbModalRoot.querySelector('#gfb-title-input');
      const subInput = gfbModalRoot.querySelector('#gfb-sub-input');
      const offerInput = gfbModalRoot.querySelector('#gfb-offer-input');
      const ctaInput = gfbModalRoot.querySelector('#gfb-cta-input');
      const progressBox = gfbModalRoot.querySelector('#gfb-progress-box');
      const progressFill = gfbModalRoot.querySelector('#gfb-progress-fill');
      const progressPct = gfbModalRoot.querySelector('#gfb-progress-percent');
      const uploadStatus = gfbModalRoot.querySelector('#gfb-upload-status');
      const submitBtn = gfbModalRoot.querySelector('#gfb-submit-btn');

      const syncPreview = () => {
        const u = imgInput.value.trim();
        previewImg.src = u;
        previewImg.style.display = u ? 'block' : 'none';
        gfbModalRoot.querySelector('#gfb-preview-title').textContent = titleInput.value.trim() || 'Banner Title';
        gfbModalRoot.querySelector('#gfb-preview-sub').textContent = subInput.value.trim();
        const offerEl = gfbModalRoot.querySelector('#gfb-preview-offer');
        offerEl.textContent = offerInput.value.trim();
        offerEl.style.display = offerInput.value.trim() ? 'inline-block' : 'none';
        const ctaEl = gfbModalRoot.querySelector('#gfb-preview-cta');
        ctaEl.textContent = ctaInput.value.trim();
        ctaEl.style.display = ctaInput.value.trim() ? 'inline-block' : 'none';
      };

      [imgInput, titleInput, subInput, offerInput, ctaInput].forEach((el) => el.addEventListener('input', syncPreview));

      gfbModalRoot.querySelector('#gfb-file-input').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        if (!allowed.includes(file.type.toLowerCase())) {
          uploadStatus.style.color = '#dc2626';
          uploadStatus.textContent = 'Invalid file type. Please choose JPG, PNG, or WEBP.';
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          uploadStatus.style.color = '#dc2626';
          uploadStatus.textContent = 'Image must be 5 MB or smaller.';
          return;
        }
        try {
          uploading = true;
          submitBtn.disabled = true;
          progressBox.style.display = 'block';
          progressFill.style.width = '10%';
          progressPct.textContent = '10%';
          uploadStatus.style.color = '#64748b';
          uploadStatus.textContent = 'Uploading to Cloudinary...';
          const res = await api.uploadBannerImage(file, null, (pct) => {
            progressFill.style.width = `${pct}%`;
            progressPct.textContent = `${pct}%`;
          });
          imageUrl = res.secure_url || res.url;
          publicId = res.public_id || null;
          imgInput.value = imageUrl;
          syncPreview();
          uploadStatus.style.color = '#16a34a';
          uploadStatus.textContent = 'Image uploaded to Cloudinary!';
        } catch (err) {
          uploadStatus.style.color = '#dc2626';
          uploadStatus.textContent = err.message || 'Upload failed.';
        } finally {
          uploading = false;
          submitBtn.disabled = false;
          progressBox.style.display = 'none';
        }
      });

      gfbModalRoot.querySelector('#gfb-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (uploading) return;
        const fd = new FormData(e.target);
        const finalImage = String(fd.get('image') || '').trim();
        if (!finalImage) {
          window.showToast?.('Banner image is required.', 'error');
          return;
        }
        const payload = {
          title: String(fd.get('title') || '').trim(),
          subtitle: String(fd.get('subtitle') || '').trim(),
          // offerText: String(fd.get('offerText') || '').trim(), // Commented out to preserve existing DB values
          ctaLabel: String(fd.get('ctaLabel') || '').trim(),
          displayOrder: Number(fd.get('displayOrder')) || 0,
          isActive: fd.get('isActive') === 'on',
          image: finalImage,
          imagePublicId: publicId,
        };
        try {
          submitBtn.disabled = true;
          submitBtn.textContent = isEdit ? 'Saving...' : 'Publishing...';
          if (isEdit) await api.updateGlobalFoodBanner(existing.id, payload);
          else await api.createGlobalFoodBanner(payload);
          close();
          window.showToast?.('Global food banner saved.', 'success');
          loadData();
        } catch (err) {
          window.showToast?.(err.message || 'Failed to save global food banner.', 'error');
          submitBtn.disabled = false;
          submitBtn.textContent = isEdit ? 'Save Banner' : 'Publish Banner';
        }
      });
    }

    container.querySelector('#btn-retry-gfb')?.addEventListener('click', () => loadData());

    container.querySelector('#btn-add-global-food-banner')?.addEventListener('click', () => openGlobalFoodBannerModal());
    container.querySelectorAll('.btn-edit-gfb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = globalFoodBanners.find((b) => b.id === btn.dataset.id);
        if (target) openGlobalFoodBannerModal(target);
      });
    });
    container.querySelectorAll('.btn-toggle-gfb').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = globalFoodBanners.find((b) => b.id === btn.dataset.id);
        if (!target) return;
        try {
          await api.updateGlobalFoodBanner(target.id, { isActive: target.isActive === false });
          loadData();
        } catch (err) {
          window.showToast?.(err.message || 'Failed to toggle banner', 'error');
        }
      });
    });
    container.querySelectorAll('.btn-delete-gfb').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this global food banner?')) return;
        try {
          await api.deleteGlobalFoodBanner(btn.dataset.id);
          loadData();
        } catch (err) {
          window.showToast?.(err.message || 'Failed to delete banner', 'error');
        }
      });
    });

    container.querySelector('#settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const updates = {
        app_mode: container.querySelector('#setting-app-mode').value,
        payment_mode: container.querySelector('#setting-payment-mode').value,
        commission_rate: Number(container.querySelector('#setting-commission-rate').value),
        cancel_fee_pct: Number(container.querySelector('#setting-cancel-fee').value),
        support_email: container.querySelector('#setting-support-email').value,
        support_phone: container.querySelector('#setting-support-phone').value
      };

      try {
        await api.updateSettings(updates);
        window.showToast('Platform configurations saved successfully.', 'success');
        loadData();
      } catch (err) {
        window.showToast(err.message, 'error');
      }
    });
  }

  loadData();
}
