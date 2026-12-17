import { api } from '../../services/api.js';

export async function renderOwnerProfileView(container) {
  container.innerHTML = `
    <div style="text-align: center; padding: 40px;">
      <i data-lucide="loader-2" style="width: 32px; height: 32px; color: var(--color-primary); animation: spin 1s linear infinite;"></i>
      <p style="margin-top: 10px; color: var(--text-muted); font-size: 0.85rem;">Loading owner profile...</p>
    </div>
  `;
  if (window.lucide) window.lucide.createIcons();

  try {
    const res = await api.getMe();
    const user = res?.user || res;

    if (!user || !user.id) {
      container.innerHTML = `
        <div class="panel-card" style="max-width: 680px; text-align: center; padding: 32px;">
          <i data-lucide="user-x" style="width: 36px; height: 36px; color: var(--text-muted); margin-bottom: 10px;"></i>
          <h3 style="margin: 0 0 6px;">Owner Profile Unavailable</h3>
          <p style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 16px;">Could not load authenticated Hotel Admin / Owner account details.</p>
          <button type="button" class="btn btn-primary" id="btn-retry-owner-profile">Retry</button>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      container.querySelector('#btn-retry-owner-profile')?.addEventListener('click', () => renderOwnerProfileView(container));
      return;
    }

    const hasSubmittedProfile = Boolean(user.ownerProfile);
    const profile = user.ownerProfile || {
      business_name: 'Registered Hospitality Partner',
      pan_no: 'Not submitted',
      gstin: 'Not submitted',
      bank_account: 'Not configured',
      kyc_status: 'pending'
    };
    const kycStatus = profile.kyc_status || 'pending';

    container.innerHTML = `
      <div style="max-width: 680px;">
        <div class="panel-card">
          <div class="card-header">
            <div class="card-title-group">
              <h2>Hotel Owner Commercial Profile</h2>
              <p>KYC compliance and banking settlement details</p>
            </div>
            <span class="status-pill ${kycStatus}">KYC: ${kycStatus}</span>
          </div>

          ${!hasSubmittedProfile ? `
            <div style="background: rgba(234, 179, 8, 0.1); border: 1px solid rgba(234, 179, 8, 0.3); border-radius: var(--radius-md); padding: 10px 14px; margin-bottom: 16px; color: #b45309; font-size: 0.85rem;">
              No commercial KYC submission is linked to this account yet. Default placeholder values are shown below.
            </div>
          ` : ''}

          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Full Legal Name</label>
              <input type="text" class="form-input" value="${user.name || ''}" readonly>
            </div>
            <div class="form-group">
              <label class="form-label">Registered Email</label>
              <input type="email" class="form-input" value="${user.email || ''}" readonly>
            </div>
          </div>

          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Business / Firm Entity Name</label>
              <input type="text" class="form-input" value="${profile.business_name || ''}" readonly>
            </div>
            <div class="form-group">
              <label class="form-label">Contact Phone</label>
              <input type="text" class="form-input" value="${user.phone || '+91 98201 00000'}" readonly>
            </div>
          </div>

          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Income Tax PAN</label>
              <input type="text" class="form-input" value="${profile.pan_no || 'Not submitted'}" readonly>
            </div>
            <div class="form-group">
              <label class="form-label">GSTIN Tax Registration</label>
              <input type="text" class="form-input" value="${profile.gstin || 'Not submitted'}" readonly>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Payout Settlement Bank Account</label>
            <input type="text" class="form-input" value="${profile.bank_account || 'Not configured'}" readonly>
          </div>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
  } catch (err) {
    container.innerHTML = `
      <div class="panel-card" style="max-width: 680px; color: var(--status-danger);">
        <p style="margin: 0 0 12px;">Error loading owner profile: ${err?.message || 'Unknown error'}</p>
        <button type="button" class="btn btn-secondary" id="btn-retry-owner-profile">Retry</button>
      </div>
    `;
    container.querySelector('#btn-retry-owner-profile')?.addEventListener('click', () => renderOwnerProfileView(container));
  }
}
