import React, { createContext, useCallback, useContext, useState } from 'react';
import { Alert } from 'react-native';
import { mobileApi } from '../services/api';

const WishlistContext = createContext({
  wishlistIds: [],
  savedHotels: [],
  loading: false,
  isWishlisted: () => false,
  toggleWishlist: async () => false,
  refreshWishlist: async () => {},
  clearWishlist: () => {},
});

export function WishlistProvider({ children }) {
  const [wishlistIds, setWishlistIds] = useState([]);
  const [savedHotels, setSavedHotels] = useState([]);
  const [loading, setLoading] = useState(false);

  const clearWishlist = useCallback(() => {
    setWishlistIds([]);
    setSavedHotels([]);
  }, []);

  const refreshWishlist = useCallback(async ({ silent = false } = {}) => {
    if (!mobileApi.token) {
      setWishlistIds([]);
      setSavedHotels([]);
      return [];
    }

    if (!silent) setLoading(true);
    try {
      const res = await mobileApi.getWishlist();
      if (res?.success) {
        const hotels = Array.isArray(res.hotels) ? res.hotels : [];
        const ids = Array.isArray(res.wishlistIds)
          ? res.wishlistIds.map(String)
          : hotels.map((h) => String(h.id || h._id));
        setSavedHotels(hotels);
        setWishlistIds([...new Set(ids)]);
        return ids;
      }
    } catch (err) {
      if (err?.status === 401) {
        setWishlistIds([]);
        setSavedHotels([]);
      } else {
        console.warn('[WISHLIST] Failed to load wishlist:', err?.message || err);
      }
    } finally {
      if (!silent) setLoading(false);
    }
    return [];
  }, []);

  const isWishlisted = useCallback(
    (hotelId) => {
      if (!hotelId) return false;
      return wishlistIds.includes(String(hotelId));
    },
    [wishlistIds]
  );

  const toggleWishlist = useCallback(
    async (hotelId) => {
      const normalizedId = String(hotelId || '').trim();
      if (!normalizedId) return false;

      if (!mobileApi.token) {
        Alert.alert(
          'Sign In Required',
          'Please log in to save hotels to your Saved Luxury Wishlist.'
        );
        return false;
      }

      const prevIds = wishlistIds;
      const prevHotels = savedHotels;
      const currentlySaved = prevIds.includes(normalizedId);

      // Optimistic UI update
      if (currentlySaved) {
        setWishlistIds(prevIds.filter((id) => id !== normalizedId));
        setSavedHotels(prevHotels.filter((h) => String(h.id || h._id) !== normalizedId));
      } else {
        setWishlistIds([...prevIds, normalizedId]);
      }

      try {
        const res = currentlySaved
          ? await mobileApi.removeWishlist(normalizedId)
          : await mobileApi.addWishlist(normalizedId);

        if (!res?.success) {
          throw new Error(res?.message || 'Could not update wishlist.');
        }

        if (Array.isArray(res.wishlistIds)) {
          setWishlistIds([...new Set(res.wishlistIds.map(String))]);
        }

        // Refresh populated hotel objects in background so WishlistScreen is up-to-date
        refreshWishlist({ silent: true });
        return !currentlySaved;
      } catch (err) {
        // Restore previous state on API failure
        setWishlistIds(prevIds);
        setSavedHotels(prevHotels);
        Alert.alert(
          'Wishlist Error',
          err?.message || 'Failed to update Saved Luxury Wishlist. Please try again.'
        );
        return currentlySaved;
      }
    },
    [wishlistIds, savedHotels, refreshWishlist]
  );

  return (
    <WishlistContext.Provider
      value={{
        wishlistIds,
        savedHotels,
        loading,
        isWishlisted,
        toggleWishlist,
        refreshWishlist,
        clearWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  return useContext(WishlistContext);
}
