const rawApiUrl = import.meta.env?.VITE_API_URL || import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000';
const API_BASE_URL = rawApiUrl.replace(/\/$/, '').endsWith('/api') ? rawApiUrl.replace(/\/$/, '') : `${rawApiUrl.replace(/\/$/, '')}/api`;

class ApiService {
  constructor() {
    this.token = localStorage.getItem('hotelhub_auth_token') || null;
    this.currentUser = JSON.parse(localStorage.getItem('hotelhub_current_user') || 'null');
  }

  setSession(token, user) {
    this.token = token;
    this.currentUser = user;
    if (token) {
      localStorage.setItem('hotelhub_auth_token', token);
      localStorage.setItem('hotelhub_current_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('hotelhub_auth_token');
      localStorage.removeItem('hotelhub_current_user');
    }
  }

  clearSession() {
    this.setSession(null, null);
  }

  async request(endpoint, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.message || `API request failed with status ${response.status}`);
        error.status = response.status;
        error.data = data;
        throw error;
      }
      return data;
    } catch (err) {
      if (!options.silent) {
        console.error(`API Error on ${endpoint}:`, err.message);
      }
      throw err;
    }
  }

  async get(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'GET' });
  }

  async post(endpoint, data = {}, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'POST',
      body: JSON.stringify(data)
    });
  }

  async put(endpoint, data = {}, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'PUT',
      body: JSON.stringify(data)
    });
  }

  async patch(endpoint, data = {}, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'PATCH',
      body: JSON.stringify(data)
    });
  }

  async delete(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'DELETE' });
  }

  // --- AUTH ---
  async login(email, password, requiredRole = null) {
    const data = await this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, requiredRole })
    });
    this.setSession(data.token, data.user);
    return data;
  }

  async adminLogin(email, password) {
    return this.login(email, password);
  }

  async hotelAdminLogin(email, password) {
    return this.login(email, password);
  }

  async register(userData) {
    const data = await this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData)
    });
    if (data.token && data.user && data.user.status === 'active') {
      this.setSession(data.token, data.user);
    }
    return data;
  }

  async adminSetup(name, email, password, phone) {
    const data = await this.request('/auth/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, phone })
    });
    this.setSession(data.token, data.user);
    return data;
  }

  async adminCreate(adminData) {
    return this.request('/auth/admin/create', {
      method: 'POST',
      body: JSON.stringify(adminData)
    });
  }

  async getMe() {
    try {
      const data = await this.request('/auth/me');
      const user = data.user || data;
      this.currentUser = user;
      localStorage.setItem('hotelhub_current_user', JSON.stringify(user));
      return user;
    } catch (err) {
      this.clearSession();
      throw err;
    }
  }

  logout() {
    this.clearSession();
    return this.request('/auth/logout', { method: 'POST' }).catch(() => {});
  }

  // --- ADMIN PROFILE & MANAGEMENT ---
  async getAdminProfile() {
    return this.request('/admin/profile');
  }

  async updateAdminProfile(name, phone) {
    const data = await this.request('/admin/profile', {
      method: 'PUT',
      body: JSON.stringify({ name, phone })
    });
    if (data.user) {
      this.currentUser = { ...this.currentUser, ...data.user };
      localStorage.setItem('hotelhub_current_user', JSON.stringify(this.currentUser));
    }
    return data;
  }

  async changeAdminPassword(currentPassword, newPassword) {
    return this.request('/admin/change-password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword })
    });
  }

  async getAdminUsers() {
    return this.request('/admin/users');
  }

  async getAdminUser(id) {
    return this.request(`/admin/users/${id}`);
  }

  async updateAdminUserStatus(id, status) {
    return this.request(`/admin/users/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });
  }

  async updateAdminUserRole(id, role, permissions) {
    return this.request(`/admin/users/${id}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role, permissions })
    });
  }

  async deleteAdminUser(id) {
    return this.request(`/admin/users/${id}`, {
      method: 'DELETE'
    });
  }

  async getAuditLogs() {
    return this.request('/admin/audit-logs');
  }

  // --- HOTELS ---
  async getHotels(params = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/hotels${query ? `?${query}` : ''}`);
  }

  async getAdminHotels() {
    return this.request('/hotels/admin');
  }

  async getOwnerHotels() {
    return this.request('/hotels/owner');
  }

  async getHotelById(id) {
    return this.request(`/hotels/${id}`);
  }

  async getHotelSummary(id) {
    return this.request(`/hotels/${id}/summary`);
  }

  async onboardHotel(hotelData) {
    return this.request('/hotels/onboard', {
      method: 'POST',
      body: JSON.stringify(hotelData)
    });
  }

  async updateHotel(id, hotelData) {
    return this.request(`/hotels/${id}`, {
      method: 'PUT',
      body: JSON.stringify(hotelData)
    });
  }

  async updateHotelStatus(id, status) {
    return this.request(`/hotels/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });
  }

  // --- ROOMS ---
  async getRoomsByHotel(hotelId) {
    return this.request(`/rooms/hotel/${hotelId}`);
  }

  async createRoom(roomData) {
    return this.request('/rooms', {
      method: 'POST',
      body: JSON.stringify(roomData)
    });
  }

  async updateRoom(id, roomData) {
    return this.request(`/rooms/${id}`, {
      method: 'PUT',
      body: JSON.stringify(roomData)
    });
  }

  async deleteRoom(id) {
    return this.request(`/rooms/${id}`, {
      method: 'DELETE'
    });
  }

  async uploadRoomImage(file, hotelId = null, onProgress = null) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}/uploads/room-image`);

      if (this.token) {
        xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
      }

      if (xhr.upload && typeof onProgress === 'function') {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 100);
            onProgress(percent);
          }
        };
      }

      xhr.onload = () => {
        let resData = {};
        try {
          resData = JSON.parse(xhr.responseText || '{}');
        } catch (e) {
          resData = { message: xhr.responseText || 'Upload failed' };
        }

        if (xhr.status >= 200 && xhr.status < 300 && resData.success) {
          resolve(resData);
        } else {
          const err = new Error(resData.message || `Upload failed with HTTP ${xhr.status}`);
          err.status = xhr.status;
          err.data = resData;
          reject(err);
        }
      };

      xhr.onerror = () => {
        reject(new Error('Network error during image upload to server.'));
      };

      const formData = new FormData();
      formData.append('image', file);
      if (hotelId) {
        formData.append('hotel_id', hotelId);
      }

      xhr.send(formData);
    });
  }

  async uploadBannerImage(file, hotelId = null, onProgress = null) {
    const uploadWithUrl = (url) => {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);

        if (this.token) {
          xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
        }

        if (xhr.upload && typeof onProgress === 'function') {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              const percent = Math.round((event.loaded / event.total) * 100);
              onProgress(percent);
            }
          };
        }

        xhr.onload = () => {
          let resData = {};
          try {
            resData = JSON.parse(xhr.responseText || '{}');
          } catch (e) {
            resData = { message: xhr.responseText || 'Upload failed' };
          }

          if (xhr.status >= 200 && xhr.status < 300 && resData.success) {
            resolve(resData);
          } else {
            const err = new Error(resData.message || `Upload failed with HTTP ${xhr.status}`);
            err.status = xhr.status;
            err.data = resData;
            reject(err);
          }
        };

        xhr.onerror = () => {
          reject(new Error('Network error during image upload to server.'));
        };

        const formData = new FormData();
        formData.append('image', file);
        if (hotelId) {
          formData.append('hotel_id', hotelId);
        }

        xhr.send(formData);
      });
    };

    try {
      return await uploadWithUrl(`${API_BASE_URL}/uploads/banner-image`);
    } catch (err) {
      // If the backend has not yet rebooted with /uploads/banner-image (HTTP 404), seamlessly fallback to /uploads/room-image
      if (err.status === 404) {
        console.warn('POST /api/uploads/banner-image not deployed yet; falling back to /api/uploads/room-image');
        return await uploadWithUrl(`${API_BASE_URL}/uploads/room-image`);
      }
      throw err;
    }
  }

  async uploadCoverImage(file, hotelId = null, onProgress = null) {
    const uploadWithUrl = (url) => {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);

        if (this.token) {
          xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
        }

        if (xhr.upload && typeof onProgress === 'function') {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              const percent = Math.round((event.loaded / event.total) * 100);
              onProgress(percent);
            }
          };
        }

        xhr.onload = () => {
          let resData = {};
          try {
            resData = JSON.parse(xhr.responseText || '{}');
          } catch (e) {
            resData = { message: xhr.responseText || 'Upload failed' };
          }

          if (xhr.status >= 200 && xhr.status < 300 && resData.success) {
            resolve(resData);
          } else {
            const err = new Error(resData.message || `Upload failed with HTTP ${xhr.status}`);
            err.status = xhr.status;
            err.data = resData;
            reject(err);
          }
        };

        xhr.onerror = () => {
          reject(new Error('Network error during image upload to server.'));
        };

        const formData = new FormData();
        formData.append('image', file);
        if (hotelId) {
          formData.append('hotel_id', hotelId);
        }

        xhr.send(formData);
      });
    };

    try {
      return await uploadWithUrl(`${API_BASE_URL}/uploads/cover-image`);
    } catch (err) {
      if (err.status === 404) {
        console.warn('POST /api/uploads/cover-image not deployed yet; falling back to /api/uploads/room-image');
        return await uploadWithUrl(`${API_BASE_URL}/uploads/room-image`);
      }
      throw err;
    }
  }

  // --- SUPER ADMIN HOME HERO BACKGROUND UPLOAD ---
  async uploadHeroImage(file, onProgress = null) {
    const uploadWithUrl = (url) => {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);

        if (this.token) {
          xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
        }

        if (xhr.upload && typeof onProgress === 'function') {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              const percent = Math.round((event.loaded / event.total) * 100);
              onProgress(percent);
            }
          };
        }

        xhr.onload = () => {
          let resData = {};
          try {
            resData = JSON.parse(xhr.responseText || '{}');
          } catch (e) {
            resData = { message: xhr.responseText || 'Upload failed' };
          }

          if (xhr.status >= 200 && xhr.status < 300 && resData.success) {
            resolve(resData);
          } else {
            const err = new Error(resData.message || `Upload failed with HTTP ${xhr.status}`);
            err.status = xhr.status;
            err.data = resData;
            reject(err);
          }
        };

        xhr.onerror = () => {
          reject(new Error('Network error during hero image upload to server.'));
        };

        const formData = new FormData();
        formData.append('image', file);
        xhr.send(formData);
      });
    };

    try {
      return await uploadWithUrl(`${API_BASE_URL}/uploads/hero-image`);
    } catch (err) {
      // If deployed backend has not yet rebooted with /uploads/hero-image (HTTP 404), seamlessly fallback to /uploads/room-image
      if (err.status === 404) {
        console.warn('POST /api/uploads/hero-image not deployed yet; falling back to /api/uploads/room-image');
        const fallbackRes = await uploadWithUrl(`${API_BASE_URL}/uploads/room-image`);
        const heroUrl = fallbackRes.secure_url || fallbackRes.url;
        await this.updateHomeHero(heroUrl, fallbackRes.public_id).catch(() => {});
        return fallbackRes;
      }
      throw err;
    }
  }

  // --- AVAILABILITY ---
  async getRoomAvailability(roomId, startDate, endDate) {
    let startStr = startDate;
    let endStr = endDate;

    // Helper to format Date object or date-compatible string as YYYY-MM-DD
    const toYMD = (d) => {
      if (!d) return null;
      if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
      const dateObj = new Date(d);
      if (isNaN(dateObj.getTime())) return null;
      const year = dateObj.getFullYear();
      const month = String(dateObj.getMonth() + 1).padStart(2, '0');
      const day = String(dateObj.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    // If second param was passed as number of days (e.g. getRoomAvailability(id, 14))
    if (typeof startDate === 'number' || (typeof startDate === 'string' && !isNaN(Number(startDate)) && startDate.length < 5)) {
      const daysCount = Number(startDate) || 14;
      const now = new Date();
      startStr = toYMD(now);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysCount);
      endStr = toYMD(end);
    } else {
      startStr = toYMD(startDate);
      endStr = toYMD(endDate);
    }

    const params = new URLSearchParams();
    if (startStr) params.append('startDate', startStr);
    if (endStr) params.append('endDate', endStr);

    const qs = params.toString();
    const primaryEndpoint = `/availability/room/${encodeURIComponent(roomId)}${qs ? `?${qs}` : ''}`;
    try {
      return await this.request(primaryEndpoint, { silent: true });
    } catch (err) {
      if (err.status === 404) {
        // Fallback to direct route /availability/:roomId for backwards/active deployment compatibility
        const fallbackEndpoint = `/availability/${encodeURIComponent(roomId)}${qs ? `?${qs}` : ''}`;
        return await this.request(fallbackEndpoint);
      }
      throw err;
    }
  }

  async blockAvailability(roomId, date, blockedCount) {
    return this.request('/availability/block', {
      method: 'POST',
      body: JSON.stringify({
        room_id: roomId,
        date,
        blocked_count: blockedCount
      })
    });
  }

  async toggleBlackoutDate(roomId, date, isBlocked) {
    return this.request('/availability/block', {
      method: 'POST',
      body: JSON.stringify({ room_id: roomId, date, is_blocked: isBlocked })
    });
  }

  // --- BOOKINGS ---
  async createBooking(bookingData) {
    return this.request('/bookings/create', {
      method: 'POST',
      body: JSON.stringify(bookingData)
    });
  }

  async getMyBookings() {
    return this.request('/bookings/my');
  }

  async getOwnerBookings() {
    return this.request('/bookings/owner');
  }

  async getAdminBookings() {
    return this.request('/bookings/admin');
  }

  async getBookingById(id) {
    return this.request(`/bookings/${id}`);
  }

  async checkInBooking(id) {
    return this.request(`/bookings/${id}/checkin`, {
      method: 'PUT'
    });
  }

  async checkInGuest(id) {
    return this.checkInBooking(id);
  }

  async checkOutBooking(id) {
    return this.request(`/bookings/${id}/checkout`, {
      method: 'PUT'
    });
  }

  async checkOutGuest(id) {
    return this.checkOutBooking(id);
  }

  async cancelBooking(id, reason) {
    return this.request(`/bookings/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  }

  // --- PAYMENTS & REFUNDS ---
  async getAdminPayments() {
    return this.request('/payments/admin');
  }

  async getAdminRefunds() {
    return this.request('/refunds/admin');
  }

  async processRefund(refundId, status, admin_notes) {
    return this.request(`/refunds/${refundId}/process`, {
      method: 'PUT',
      body: JSON.stringify({ status, admin_notes })
    });
  }

  // --- COMMISSIONS ---
  async getCommissionLedger() {
    return this.request('/commissions/ledger');
  }

  async getOwnerEarnings() {
    return this.request('/commissions/owner-earnings');
  }

  async updateCommissionRate(rate) {
    return this.request('/commissions/rate', {
      method: 'PUT',
      body: JSON.stringify({ rate })
    });
  }

  // --- REVIEWS ---
  async getReviews(hotelId) {
    return this.request(`/reviews/hotel/${hotelId}`);
  }

  async submitReview(reviewData) {
    return this.request('/reviews', {
      method: 'POST',
      body: JSON.stringify(reviewData)
    });
  }

  // --- SUPPORT TICKETS ---
  async getSupportTickets() {
    return this.request('/support/tickets');
  }

  async createSupportTicket(ticketData) {
    return this.request('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(ticketData)
    });
  }

  async replySupportTicket(id, text, new_status = null) {
    return this.request(`/support/tickets/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text, new_status })
    });
  }

  async updateSupportTicketStatus(id, status) {
    return this.request(`/support/tickets/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });
  }

  async updateTicketStatus(id, status) {
    return this.updateSupportTicketStatus(id, status);
  }

  // --- HOTEL ADMIN API ---
  async getHotelAdminDashboard() {
    return this.request('/hotel-admin/dashboard');
  }

  async getHotelAdminKpis() {
    return this.request('/hotel-admin/dashboard');
  }

  async getHotelAdminHotel() {
    return this.request('/hotel-admin/hotel');
  }

  async getHotelAdminProperty() {
    return this.request('/hotel-admin/property');
  }

  async updateHotelAdminHotel(hotelData) {
    return this.request('/hotel-admin/hotel', {
      method: 'PUT',
      body: JSON.stringify(hotelData)
    });
  }

  async updateHotelAdminProperty(propertyData) {
    return this.request('/hotel-admin/property', {
      method: 'PUT',
      body: JSON.stringify(propertyData)
    });
  }

  async getHotelAdminRooms() {
    return this.request('/hotel-admin/rooms');
  }

  async createHotelAdminRoom(roomData) {
    return this.request('/hotel-admin/rooms', {
      method: 'POST',
      body: JSON.stringify(roomData)
    });
  }

  async updateHotelAdminRoom(id, roomData) {
    return this.request(`/hotel-admin/rooms/${id}`, {
      method: 'PUT',
      body: JSON.stringify(roomData)
    });
  }

  async deleteHotelAdminRoom(id) {
    return this.request(`/hotel-admin/rooms/${id}`, {
      method: 'DELETE'
    });
  }

  async getHotelAdminAvailability() {
    return this.request('/hotel-admin/availability');
  }

  async updateHotelAdminAvailability(data) {
    return this.request('/hotel-admin/availability', {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  }

  async getHotelAdminBookings() {
    return this.request('/hotel-admin/bookings');
  }

  async getHotelAdminCheckIns() {
    return this.request('/hotel-admin/check-ins');
  }

  async hotelAdminCheckIn(bookingId) {
    return this.request('/hotel-admin/check-in', {
      method: 'POST',
      body: JSON.stringify({ bookingId })
    });
  }

  async hotelAdminCheckOut(bookingId) {
    return this.request('/hotel-admin/check-out', {
      method: 'POST',
      body: JSON.stringify({ bookingId })
    });
  }

  async getHotelAdminEarnings() {
    return this.request('/hotel-admin/earnings');
  }

  async getHotelAdminSupport() {
    return this.request('/hotel-admin/support');
  }

  async getHotelAdminProfile() {
    return this.request('/hotel-admin/profile');
  }

  async updateHotelAdminProfile(profileData) {
    return this.request('/hotel-admin/profile', {
      method: 'PUT',
      body: JSON.stringify(profileData)
    });
  }

  // --- HOTEL ADMIN BANNERS ---
  async getHotelAdminBanners() {
    return this.request('/hotel-admin/banners');
  }

  async createHotelAdminBanner(bannerData) {
    return this.request('/hotel-admin/banners', {
      method: 'POST',
      body: JSON.stringify(bannerData)
    });
  }

  async updateHotelAdminBanner(id, bannerData) {
    return this.request(`/hotel-admin/banners/${id}`, {
      method: 'PUT',
      body: JSON.stringify(bannerData)
    });
  }

  async updateHotelAdminBannerStatus(id, isActive) {
    return this.request(`/hotel-admin/banners/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive })
    });
  }

  async deleteHotelAdminBanner(id) {
    return this.request(`/hotel-admin/banners/${id}`, {
      method: 'DELETE'
    });
  }

  // --- OWNER KYC ---
  async getOwnerKYCList() {
    return this.request('/owners/kyc');
  }

  async getOwnersKyc() {
    return this.request('/owners/kyc');
  }

  async updateOwnerKYCStatus(userId, status, reason = null) {
    return this.request(`/owners/${userId}/kyc`, {
      method: 'PUT',
      body: JSON.stringify({ status, reason })
    });
  }

  async updateOwnerKyc(userId, status, reason = null) {
    return this.updateOwnerKYCStatus(userId, status, reason);
  }

  async updateOwnerKYC(userId, status, reason = null) {
    return this.updateOwnerKYCStatus(userId, status, reason);
  }

  // --- REPORTS & KPIS ---
  async getAdminKpis() {
    let res;
    try {
      res = await this.request('/reports/admin-kpis');
    } catch (e) {
      try {
        res = await this.request('/admin/kpis');
      } catch (e2) {
        try {
          res = await this.request('/admin/dashboard');
        } catch (e3) {
          res = { success: true, data: {}, kpis: {} };
        }
      }
    }

    const rawKpis = res?.kpis || res?.data || {};
    const totalHotels = rawKpis.total_hotels ?? rawKpis.totalHotels ?? 0;
    const verifiedHotels = rawKpis.verified_hotels ?? rawKpis.verifiedHotels ?? 0;
    const underReviewHotels = rawKpis.pending_hotels ?? rawKpis.underReviewHotels ?? 0;
    const totalBookings = rawKpis.total_bookings ?? rawKpis.totalBookings ?? 0;
    const todayBookings = rawKpis.todays_bookings ?? rawKpis.todayBookings ?? 0;
    const upcomingCheckIns = rawKpis.upcoming_checkins_count ?? rawKpis.upcomingCheckIns ?? 0;
    const grossPlatformVolume = rawKpis.total_gmv ?? rawKpis.grossPlatformVolume ?? 0;
    const netPlatformCommission = rawKpis.platform_revenue ?? rawKpis.netPlatformCommission ?? rawKpis.platformCommission ?? 0;
    const activeInHouseStays = rawKpis.active_in_house_stays ?? rawKpis.checked_in_bookings_count ?? rawKpis.activeInHouseStays ?? 0;
    const upcomingCheckOuts = rawKpis.upcoming_checkouts_count ?? rawKpis.upcomingCheckOuts ?? 0;
    const cancelledRefunded = rawKpis.cancelled_bookings_count ?? rawKpis.cancelledRefunded ?? 0;

    return {
      success: true,
      data: {
        totalHotels,
        verifiedHotels,
        underReviewHotels,
        totalBookings,
        todayBookings,
        upcomingCheckIns,
        grossPlatformVolume,
        netPlatformCommission,
        activeInHouseStays,
        upcomingCheckOuts,
        cancelledRefunded,
        pendingKYC: rawKpis.pending_kyc_count ?? rawKpis.pendingKYC ?? 0,
        pendingRefunds: rawKpis.pending_refunds_count ?? rawKpis.pendingRefunds ?? 0
      },
      kpis: {
        total_hotels: totalHotels,
        verified_hotels: verifiedHotels,
        pending_hotels: underReviewHotels,
        total_bookings: totalBookings,
        todays_bookings: todayBookings,
        total_gmv: grossPlatformVolume,
        platform_revenue: netPlatformCommission,
        active_in_house_stays: activeInHouseStays,
        checked_in_bookings_count: activeInHouseStays,
        upcoming_checkins_count: upcomingCheckIns,
        upcoming_checkouts_count: upcomingCheckOuts,
        cancelled_bookings_count: cancelledRefunded,
        pending_refunds_count: rawKpis.pending_refunds_count ?? rawKpis.pendingRefunds ?? 0,
        pending_kyc_count: rawKpis.pending_kyc_count ?? rawKpis.pendingKYC ?? 0
      }
    };
  }

  async getAdminKPIs() {
    return this.getAdminKpis();
  }

  async getOwnerKPIs() {
    return this.request('/reports/owner-kpis');
  }

  async getOwnerKpis() {
    return this.request('/reports/owner-kpis');
  }

  async getDailyReport() {
    return this.request('/reports/daily');
  }

  async getMonthlyReport() {
    return this.request('/reports/monthly');
  }

  // --- SETTINGS ---
  async getSettings() {
    return this.request('/settings');
  }

  async updateSettings(settingsData) {
    return this.request('/settings', {
      method: 'PUT',
      body: JSON.stringify(settingsData)
    });
  }

  // --- HOME HERO BACKGROUND (Super Admin Only) ---
  async getHomeHero() {
    try {
      return await this.request('/settings/home-hero');
    } catch (err) {
      if (err.status === 404) {
        const res = await this.request('/settings');
        const ps = res?.settings || {};
        const heroUrl = ps.home_hero_bg_image || null;
        return {
          success: true,
          image_url: heroUrl,
          hero_image: heroUrl,
          public_id: ps.home_hero_bg_public_id || null,
          enabled: ps.home_hero_bg_enabled !== false,
          position_x: ps.home_hero_bg_position_x ?? 50,
          position_y: ps.home_hero_bg_position_y ?? 50,
          background_size: ps.home_hero_bg_size || 'cover',
          overlay_opacity: ps.home_hero_bg_overlay_opacity ?? 0.35,
          updated_at: ps.home_hero_bg_updated_at || null
        };
      }
      throw err;
    }
  }

  async updateHomeHero(imageUrlOrConfig, publicId = null) {
    const payload = (imageUrlOrConfig && typeof imageUrlOrConfig === 'object')
      ? imageUrlOrConfig
      : { image_url: imageUrlOrConfig, public_id: publicId };
    try {
      return await this.request('/settings/home-hero', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    } catch (err) {
      if (err.status === 404) {
        return await this.request('/settings', {
          method: 'PUT',
          body: JSON.stringify({ home_hero_bg_image: payload.image_url ?? null })
        });
      }
      throw err;
    }
  }

  async removeHomeHero() {
    try {
      return await this.request('/settings/home-hero', {
        method: 'DELETE'
      });
    } catch (err) {
      if (err.status === 404) {
        return await this.request('/settings', {
          method: 'PUT',
          body: JSON.stringify({ home_hero_bg_image: null })
        });
      }
      throw err;
    }
  }

  async getDarkHomeHero() {
    return await this.request('/settings/home-hero-dark');
  }

  async updateDarkHomeHero(imageUrlOrConfig, publicId = null) {
    const payload = (imageUrlOrConfig && typeof imageUrlOrConfig === 'object')
      ? imageUrlOrConfig
      : { image_url: imageUrlOrConfig, public_id: publicId };
    return await this.request('/settings/home-hero-dark', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  async removeDarkHomeHero() {
    return await this.request('/settings/home-hero-dark', {
      method: 'DELETE'
    });
  }

  // --- PICKUP SERVICE ---
  async getHotelPickupSettings(hotelId) {
    return this.request(`/hotels/${hotelId}/pickup-settings`);
  }

  async updateHotelPickupSettings(hotelId, pickup_service_enabled) {
    return this.request(`/hotels/${hotelId}/pickup-settings`, {
      method: 'PUT',
      body: JSON.stringify({ pickup_service_enabled })
    });
  }

  async addPickupLocation(hotelId, locationData) {
    return this.request(`/hotels/${hotelId}/pickup-locations`, {
      method: 'POST',
      body: JSON.stringify(locationData)
    });
  }

  async updatePickupLocation(hotelId, locationId, locationData) {
    return this.request(`/hotels/${hotelId}/pickup-locations/${locationId}`, {
      method: 'PUT',
      body: JSON.stringify(locationData)
    });
  }

  async deletePickupLocation(hotelId, locationId) {
    return this.request(`/hotels/${hotelId}/pickup-locations/${locationId}`, {
      method: 'DELETE'
    });
  }

  async addPickupVehicle(hotelId, vehicleData) {
    return this.request(`/hotels/${hotelId}/pickup-vehicles`, {
      method: 'POST',
      body: JSON.stringify(vehicleData)
    });
  }

  async updatePickupVehicle(hotelId, vehicleId, vehicleData) {
    return this.request(`/hotels/${hotelId}/pickup-vehicles/${vehicleId}`, {
      method: 'PUT',
      body: JSON.stringify(vehicleData)
    });
  }

  async deletePickupVehicle(hotelId, vehicleId) {
    return this.request(`/hotels/${hotelId}/pickup-vehicles/${vehicleId}`, {
      method: 'DELETE'
    });
  }

  async getPickups(params = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/pickups?${query}`);
  }

  async getPickupDetails(id) {
    return this.request(`/pickups/${id}`);
  }

  async updatePickupStatus(id, status, notes = '') {
    return this.request(`/pickups/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes })
    });
  }

  async assignPickupDriver(id, driverData) {
    return this.request(`/pickups/${id}/assign-driver`, {
      method: 'POST',
      body: JSON.stringify(driverData)
    });
  }

  // --- SUPPORT TICKETS ---
  async getSupportTickets(userId = null) {
    const endpoint = userId ? `/support/tickets?user_id=${userId}` : '/support/tickets';
    return this.request(endpoint);
  }

  async createSupportTicket(ticketData) {
    return this.request('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(ticketData)
    });
  }

  async replySupportTicket(id, text, newStatus = null) {
    return this.request(`/support/tickets/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text, new_status: newStatus })
    });
  }

  async updateTicketStatus(id, status) {
    return this.request(`/support/tickets/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });
  }

  async uploadFoodItemImage(file, hotelId, onProgress = null) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}/uploads/food-image`);

      if (this.token) {
        xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
      }

      if (xhr.upload && typeof onProgress === 'function') {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            onProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
      }

      xhr.onload = () => {
        let response = {};
        try {
          response = JSON.parse(xhr.responseText || '{}');
        } catch (_) {
          response = { message: xhr.responseText || 'Image upload failed.' };
        }

        if (xhr.status >= 200 && xhr.status < 300 && response.success) {
          resolve(response);
          return;
        }

        const error = new Error(response.message || `Image upload failed with HTTP ${xhr.status}.`);
        error.status = xhr.status;
        error.data = response;
        reject(error);
      };

      xhr.onerror = () => reject(new Error('Network error during food image upload.'));
      xhr.ontimeout = () => reject(new Error('Food image upload timed out. Please try again.'));
      xhr.timeout = 120000;

      const formData = new FormData();
      formData.append('hotel_id', hotelId);
      formData.append('image', file);
      xhr.send(formData);
    });
  }

  // --- FOOD MANAGEMENT (Hotel Admin / Owner) ---
  async getMyFoodItems() {
    return this.request('/food/admin/my-food');
  }

  async createFoodItem(payload) {
    return this.request('/food/admin', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async updateFoodItem(id, payload) {
    return this.request(`/food/admin/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  async deleteFoodItem(id) {
    return this.request(`/food/admin/${id}`, {
      method: 'DELETE'
    });
  }

  async getMyHotelFoodOrders() {
    return this.request('/food/admin/orders');
  }

  async updateFoodOrderStatus(orderId, orderStatus) {
    return this.request(`/food/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ orderStatus })
    });
  }

  async getRoomBillingSetting() {
    return this.request('/food/admin/room-billing');
  }

  async updateRoomBillingSetting(room_billing_enabled, hotel_id = null) {
    return this.request('/food/admin/room-billing', {
      method: 'PUT',
      body: JSON.stringify({ room_billing_enabled, hotel_id })
    });
  }

  async getMyFoodBanners() {
    return this.request('/food/admin/banners');
  }

  async createFoodBanner(payload) {
    return this.request('/food/admin/banners', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async updateFoodBanner(bannerId, payload) {
    return this.request(`/food/admin/banners/${bannerId}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  async deleteFoodBanner(bannerId) {
    return this.request(`/food/admin/banners/${bannerId}`, {
      method: 'DELETE'
    });
  }

  async getGlobalFoodBanners() {
    return this.request('/food/admin/global-banners');
  }

  async createGlobalFoodBanner(payload) {
    return this.request('/food/admin/global-banners', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async updateGlobalFoodBanner(bannerId, payload) {
    return this.request(`/food/admin/global-banners/${bannerId}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  async deleteGlobalFoodBanner(bannerId) {
    return this.request(`/food/admin/global-banners/${bannerId}`, {
      method: 'DELETE'
    });
  }
}

export const api = new ApiService();
export const getAdminKpis = () => api.getAdminKpis();
export const getOwnerKpis = () => api.getOwnerKPIs();
export default api;
