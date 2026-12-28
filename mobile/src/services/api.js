import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const AUTH_SESSION_STORAGE_KEY = '@bengal_stay_auth_session';

const DEFAULT_URL = 'https://hotel-appllication.onrender.com/api';
// Prioritize EXPO_PUBLIC_API_URL for local dev; default to production deployed backend
const BASE_URL = (process.env.EXPO_PUBLIC_API_URL && process.env.EXPO_PUBLIC_API_URL.trim()) || DEFAULT_URL;

// Default timeout: 30 seconds to allow for cloud backend cold starts (e.g. Render free tier)
const DEFAULT_TIMEOUT_MS = 30000;

class MobileApiService {
  constructor() {
    this.token = null;
    this.currentUser = null;
    this._sessionRestored = false;
    this._restorePromise = null;
  }

  async _persistSession(token, user) {
    try {
      if (token) {
        await AsyncStorage.setItem(
          AUTH_SESSION_STORAGE_KEY,
          JSON.stringify({ token, user: user || null })
        );
      } else {
        await AsyncStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      }
    } catch (e) {
      console.warn('[Mobile API] Session storage write warning:', e.message);
    }
  }

  async restoreSession() {
    if (this._sessionRestored) {
      return { token: this.token, user: this.currentUser };
    }
    if (!this._restorePromise) {
      this._restorePromise = (async () => {
        try {
          const raw = await AsyncStorage.getItem(AUTH_SESSION_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.token === 'string' && parsed.token.trim()) {
              this.token = parsed.token;
              this.currentUser = parsed.user || null;
            }
          }
        } catch (e) {
          console.warn('[Mobile API] Session restore warning:', e.message);
        } finally {
          this._sessionRestored = true;
          this._restorePromise = null;
        }
        return { token: this.token, user: this.currentUser };
      })();
    }
    return this._restorePromise;
  }

  async clearSession() {
    this.token = null;
    this.currentUser = null;
    this._sessionRestored = true;
    await this._persistSession(null, null);
  }

  async setToken(token, user) {
    this.token = token || null;
    this.currentUser = user || null;
    this._sessionRestored = true;
    await this._persistSession(this.token, this.currentUser);
  }

  async logout() {
    try {
      await this.restoreSession();
      if (this.token) {
        try {
          const savedFcmToken = await AsyncStorage.getItem('@hotelhub_fcm_token');
          if (savedFcmToken) {
            await this.unregisterNotificationToken(savedFcmToken);
            await AsyncStorage.removeItem('@hotelhub_fcm_token');
          }
        } catch (_) {}
        await this.request('/auth/logout', { method: 'POST' });
      }
    } catch (e) {
      console.warn('[Mobile API] Logout API error:', e.message);
    } finally {
      await this.clearSession();
    }
  }

  async request(endpoint, options = {}) {
    const {
      timeout = DEFAULT_TIMEOUT_MS,
      signal: callerSignal,
      headers: callerHeaders,
      auth = true,
      ...fetchOptions
    } = options;

    if (auth && !this._sessionRestored) {
      await this.restoreSession();
    }

    const headers = {
      'Content-Type': 'application/json',
      ...callerHeaders
    };

    if (auth && this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    // Check if caller's signal is already aborted before starting
    if (callerSignal?.aborted) {
      const abortError = new Error(callerSignal.reason?.message || callerSignal.reason || 'Request was cancelled');
      abortError.name = 'AbortError';
      abortError.isCancelled = true;
      throw abortError;
    }

    // Create an independent AbortController for this specific request
    const controller = new AbortController();
    let isTimedOut = false;
    let timeoutId = null;

    // Chain caller's signal to our request controller
    const handleCallerAbort = () => {
      try {
        controller.abort(callerSignal?.reason || new Error('Request was cancelled'));
      } catch (_) {
        controller.abort();
      }
    };

    if (callerSignal) {
      callerSignal.addEventListener('abort', handleCallerAbort);
    }

    // Setup request timeout if configured
    if (timeout && timeout > 0) {
      timeoutId = setTimeout(() => {
        isTimedOut = true;
        const timeoutReason = new Error(`Request to ${endpoint} timed out after ${timeout}ms`);
        timeoutReason.name = 'TimeoutError';
        timeoutReason.isTimeout = true;
        try {
          controller.abort(timeoutReason);
        } catch (_) {
          controller.abort();
        }
      }, timeout);
    }

    try {
      const url = `${BASE_URL}${endpoint}`;
      const isFoodBannerRequest = endpoint.startsWith('/food/banners');
      const isFoodCheckoutRequest = [
        '/food/orders/razorpay/create',
        '/food/orders/razorpay/verify',
        '/food/orders/room-bill',
      ].includes(endpoint);
      if (__DEV__ && isFoodCheckoutRequest) {
        console.log('[FoodCheckout] API request started:', {
          url,
          method: String(fetchOptions.method || 'GET').toUpperCase(),
          authenticated: Boolean(auth && this.token),
        });
      }
      if (__DEV__ && isFoodBannerRequest) {
        console.log('[FoodBannerCarousel] Requesting banner API:', url);
      }
      const res = await fetch(url, {
        ...fetchOptions,
        headers,
        signal: controller.signal
      });

      let data;
      const contentType = res.headers?.get?.('content-type') || '';
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        try {
          data = JSON.parse(text);
        } catch (_) {
          data = { message: text };
        }
      }

      if (__DEV__ && isFoodBannerRequest) {
        const bannerCount = Array.isArray(data?.banners) ? data.banners.length : 'unavailable';
        console.log(`[FoodBannerCarousel] Banner API HTTP ${res.status}; response count: ${bannerCount}`);
      }
      if (__DEV__ && isFoodCheckoutRequest) {
        console.log('[FoodCheckout] API response:', {
          url,
          status: res.status,
          ok: res.ok,
          success: data?.success,
          message: data?.message || null,
          orderId: data?.foodOrderId || data?.order?.orderId || null,
        });
      }

      if (!res.ok) {
        const isDefinitiveTokenFailure = Boolean(
          data?.isExpired ||
          data?.isRevoked ||
          data?.code === 'TOKEN_EXPIRED' ||
          data?.code === 'TOKEN_REVOKED' ||
          data?.code === 'INVALID_TOKEN' ||
          endpoint === '/auth/me' ||
          endpoint === '/auth/profile'
        );
        if (
          res.status === 401 &&
          auth &&
          this.token &&
          endpoint !== '/auth/login' &&
          endpoint !== '/auth/register' &&
          isDefinitiveTokenFailure
        ) {
          await this.clearSession();
        }
        const error = new Error(data?.message || `Mobile API error: ${res.status}`);
        error.status = res.status;
        error.data = data;
        throw error;
      }

      return data;
    } catch (err) {
      // 1. Timeout Error
      if (isTimedOut || err.name === 'TimeoutError' || err.isTimeout) {
        const timeoutErr = new Error(`Request to ${endpoint} timed out after ${timeout}ms. Please check your connection.`);
        timeoutErr.name = 'TimeoutError';
        timeoutErr.isTimeout = true;
        console.warn(`[Mobile API] Timeout on ${endpoint}: ${timeoutErr.message}`);
        throw timeoutErr;
      }

      // 2. Caller Intentional Cancellation / Abort
      if (callerSignal?.aborted || err.name === 'AbortError' || err.isCancelled) {
        const cancelErr = new Error(err.message || 'Request was cancelled');
        cancelErr.name = 'AbortError';
        cancelErr.isCancelled = true;
        // Do not log intentional cancellations as fatal errors
        throw cancelErr;
      }

      // 3. Genuine Network or Server Error
      console.warn(`[Mobile API] Error${err.status ? ` (HTTP ${err.status})` : ''} on ${endpoint}:`, err.message);
      throw err;
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      if (callerSignal) {
        callerSignal.removeEventListener('abort', handleCallerAbort);
      }
    }
  }

  // --- AUTH ---
  async login(email, password, options = {}) {
    const data = await this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, requiredRole: 'customer' }),
      ...options
    });
    await this.setToken(data.token, data.user);
    return data;
  }

  async register(name, email, password, phone, options = {}) {
    const data = await this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, phone, role: 'customer' }),
      ...options
    });
    await this.setToken(data.token, data.user);
    return data;
  }

  // --- HOTELS ---
  async searchHotels(params = {}, options = {}) {
    const query = new URLSearchParams(params).toString();
    const endpoint = query ? `/hotels?${query}` : '/hotels';
    return this.request(endpoint, options);
  }

  async getHotelDetails(id, options = {}) {
    if (!id || id === 'undefined' || id === 'null') {
      throw new Error(`getHotelDetails requires a valid hotel ID, received: ${id}`);
    }
    return this.request(`/hotels/${id}`, options);
  }

  async getHotelSummary(id, options = {}) {
    if (!id || id === 'undefined' || id === 'null') {
      throw new Error(`getHotelSummary requires a valid hotel ID, received: ${id}`);
    }
    return this.request(`/hotels/${id}/summary`, options);
  }

  // --- BOOKING & PAYMENTS ---
  async createRazorpayOrder(payload, options = {}) {
    return this.request('/payments/create-order', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options
    });
  }

  async verifyRazorpayPayment(payload, options = {}) {
    return this.request('/payments/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options
    });
  }

  async createBooking(payload, options = {}) {
    return this.request('/bookings/create', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options
    });
  }

  async getMyBookings(options = {}) {
    return this.request('/bookings/my', options);
  }

  async getBookingDetails(id, options = {}) {
    return this.request(`/bookings/${id}`, options);
  }

  async cancelBooking(id, reason, options = {}) {
    return this.request(`/bookings/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
      ...options
    });
  }

  // --- REVIEWS ---
  async submitReview(payload, options = {}) {
    return this.request('/reviews', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options
    });
  }

  // --- SUPPORT ---
  async getMyTickets(options = {}) {
    return this.request('/support/tickets', options);
  }

  async createTicket(payload, options = {}) {
    return this.request('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options
    });
  }

  async replyTicket(id, text, options = {}) {
    return this.request(`/support/tickets/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text }),
      ...options
    });
  }

  // ============================================================================
  // CUSTOMER PROFILE & SETTINGS
  // ============================================================================
  async getProfile(options = {}) {
    const res = await this.request('/auth/profile', options);
    if (res.user) {
      this.currentUser = { ...this.currentUser, ...res.user };
      this._persistSession(this.token, this.currentUser);
    }
    return res;
  }

  async updateProfile(data, options = {}) {
    const res = await this.request('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
      ...options
    });
    if (res.user) {
      this.currentUser = { ...this.currentUser, ...res.user };
      this._persistSession(this.token, this.currentUser);
    }
    return res;
  }

  async deleteAccount(options = {}) {
    const res = await this.request('/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirm: true, confirmation: 'DELETE' }),
      ...options
    });
    try {
      await AsyncStorage.removeItem('@hotelhub_fcm_token');
    } catch (_) {}
    await this.clearSession();
    return res;
  }

  async uploadProfilePhoto(asset, onProgress) {
    if (!this.token) {
      const authErr = new Error('Please sign in to upload a profile photo.');
      authErr.status = 401;
      throw authErr;
    }

    const uri = asset?.uri;
    if (!uri) {
      throw new Error('No image URI selected.');
    }

    const filename = asset.fileName || uri.split('/').pop() || `profile_${Date.now()}.jpg`;
    const extMatch = /\.(\w+)$/.exec(filename);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const mimeType = asset.mimeType || (ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg'));

    const formData = new FormData();
    if (Platform.OS === 'web') {
      let webFile = asset.file;
      if (!webFile) {
        const uriRes = await fetch(uri);
        const blob = await uriRes.blob();
        const resolvedType = blob.type || mimeType || 'image/jpeg';
        webFile = typeof File !== 'undefined'
          ? new File([blob], filename, { type: resolvedType })
          : blob;
      }
      formData.append('image', webFile);
    } else {
      formData.append('image', {
        uri,
        name: filename,
        type: mimeType,
      });
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${BASE_URL}/uploads/profile-photo`);
      xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
      xhr.timeout = DEFAULT_TIMEOUT_MS;

      if (xhr.upload && typeof onProgress === 'function') {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            onProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
      }

      xhr.onload = () => {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || '{}');
        } catch (_) {}

        if (xhr.status >= 200 && xhr.status < 300 && data?.success) {
          resolve(data);
        } else {
          const err = new Error(data?.message || `Upload failed (HTTP ${xhr.status})`);
          err.status = xhr.status;
          reject(err);
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading profile photo. Please check your connection.'));
      xhr.ontimeout = () => reject(new Error('Profile photo upload timed out. Please retry.'));
      xhr.send(formData);
    });
  }

  async getSettings(options = {}) {
    return this.request('/auth/settings', options);
  }

  async updateSettings(data, options = {}) {
    return this.request('/auth/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
      ...options
    });
  }

  // ============================================================================
  // WISHLIST, OFFERS, REWARDS, MEMBERSHIP, PAYMENT METHODS
  // ============================================================================
  async getWishlist(options = {}) {
    return this.request('/wishlist', options);
  }

  async addWishlist(hotelId, options = {}) {
    return this.request(`/wishlist/${hotelId}`, { method: 'POST', ...options });
  }

  async removeWishlist(hotelId, options = {}) {
    return this.request(`/wishlist/${hotelId}`, { method: 'DELETE', ...options });
  }

  async getOffers(options = {}) {
    return this.request('/offers', options);
  }

  async getRewards(options = {}) {
    return this.request('/rewards', options);
  }

  async getMembership(options = {}) {
    return this.request('/membership', options);
  }

  async getPaymentMethods(options = {}) {
    return this.request('/payment-methods', options);
  }

  // --- FOOD & BANNERS ---
  async getFoodItems(params = {}, options = {}) {
    if (params && (params.signal || params.timeout || params.headers) && Object.keys(options).length === 0) {
      return this.request('/food', params);
    }
    const cleanParams = Object.fromEntries(
      Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
    );
    const query = new URLSearchParams(cleanParams).toString();
    const endpoint = query ? `/food?${query}` : '/food';
    return this.request(endpoint, options);
  }

  async getFoodBanners(hotelId, options = {}) {
    if (!hotelId) return { success: true, count: 0, banners: [] };
    return this.request(`/food/banners?hotelId=${encodeURIComponent(hotelId)}`, {
      ...options,
      auth: false,
    });
  }

  async getGlobalFoodBanners(options = {}) {
    return this.request('/food/banners?scope=global', {
      ...options,
      auth: false,
    });
  }

  async getHotelFoodItems(hotelId, params = {}, options = {}) {
    if (!hotelId || hotelId === 'undefined' || hotelId === 'null') {
      throw new Error(`getHotelFoodItems requires a valid hotel ID, received: ${hotelId}`);
    }
    const cleanParams = Object.fromEntries(
      Object.entries({ includeUnavailable: 'true', ...(params || {}) }).filter(
        ([, v]) => v !== undefined && v !== null && v !== ''
      )
    );
    const query = new URLSearchParams(cleanParams).toString();
    const endpoint = query ? `/food/hotel/${hotelId}?${query}` : `/food/hotel/${hotelId}`;
    return this.request(endpoint, options);
  }

  async getFoodOrderStatus(orderId, options = {}) {
    return this.request(`/food/orders/${orderId}`, options);
  }

  async getFoodPaymentOptions(hotelId, options = {}) {
    return this.request(`/food/orders/payment-options?hotelId=${encodeURIComponent(hotelId)}`, options);
  }

  async createFoodRazorpayOrder(payload, options = {}) {
    return this.request('/food/orders/razorpay/create', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options,
    });
  }

  async verifyFoodRazorpayPayment(payload, options = {}) {
    return this.request('/food/orders/razorpay/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options,
    });
  }

  async placeFoodRoomBillOrder(payload, options = {}) {
    return this.request('/food/orders/room-bill', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options,
    });
  }

  async placeFoodOrder(payload, options = {}) {
    return this.request('/food/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options,
    });
  }

  async getMyFoodOrders(options = {}) {
    const endpoint = '/food/orders/my';
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.log('[Mobile API] Request:', `${BASE_URL}${endpoint}`, '| Auth:', Boolean(this.token));
    }
    const res = await this.request(endpoint, options);
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.log('[Mobile API] Response:', endpoint, {
        success: res?.success,
        count: res?.count,
        ordersLength: Array.isArray(res?.orders) ? res.orders.length : 'non-array',
      });
    }
    return res;
  }

  // getBanners() supports optional filter parameters e.g. { hotel_id }
  async getBanners(params = {}, options = {}) {
    const query = new URLSearchParams(params).toString();
    const endpoint = query ? `/banners?${query}` : '/banners';
    return this.request(endpoint, options);
  }

  // --- NOTIFICATIONS & FCM ---
  async registerNotificationToken(payload, options = {}) {
    return this.request('/notifications/register-token', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options,
    });
  }

  async unregisterNotificationToken(token, options = {}) {
    return this.request('/notifications/unregister-token', {
      method: 'POST',
      body: JSON.stringify({ token }),
      ...options,
    });
  }

  async getNotifications(limit = 40, options = {}) {
    return this.request(`/notifications?limit=${limit}`, options);
  }

  async getUnreadNotificationCount(options = {}) {
    return this.request('/notifications/unread-count', options);
  }

  async markNotificationRead(id, options = {}) {
    return this.request(`/notifications/${id}/read`, {
      method: 'PATCH',
      ...options,
    });
  }

  async markAllNotificationsRead(options = {}) {
    return this.request('/notifications/read-all', {
      method: 'PATCH',
      ...options,
    });
  }

  async deleteNotification(id, options = {}) {
    return this.request(`/notifications/${id}`, {
      method: 'DELETE',
      ...options,
    });
  }

  // --- PLATFORM SETTINGS & HOME HERO (Super Admin managed) ---
  async getHomeHero(options = {}) {
    try {
      return await this.request('/settings/home-hero', options);
    } catch (err) {
      try {
        const res = await this.request('/settings', options);
        return {
          success: true,
          image_url: res?.settings?.home_hero_bg_image || null,
          hero_image: res?.settings?.home_hero_bg_image || null
        };
      } catch (_) {}
      throw err;
    }
  }
}

export const mobileApi = new MobileApiService();
