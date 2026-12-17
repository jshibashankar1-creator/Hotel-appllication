import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import { Alert } from 'react-native';

const CartContext = createContext(null);

export function getFoodId(item) {
  return String(item?._id || item?.id || '');
}

export function getFoodHotelId(item) {
  const hotel = item?.hotel;
  const hotelReference = hotel && typeof hotel === 'object'
    ? hotel.id || hotel._id || hotel.hotelId || hotel.hotel_id
    : hotel;
  return String(item?.hotelId || item?.hotel_id || hotelReference || '');
}

export function getFoodHotelName(item) {
  return item?.hotel?.name || item?.hotelName || 'Partner Hotel';
}

export function getEntryOriginalUnitPrice(entry) {
  const base = Number(entry?.item?.originalPrice ?? entry?.item?.price) || 0;
  const addonsSum = Array.isArray(entry?.selectedAddons)
    ? entry.selectedAddons.reduce((s, a) => s + (Number(a?.price) || 0), 0)
    : 0;
  return base + addonsSum;
}

export function getEntryUnitPrice(entry) {
  const base = Number(entry?.item?.discountedPrice ?? entry?.item?.price) || 0;
  const addonsSum = Array.isArray(entry?.selectedAddons)
    ? entry.selectedAddons.reduce((s, a) => s + (Number(a?.price) || 0), 0)
    : 0;
  return base + addonsSum;
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState([]);

  const getCartQuantity = useCallback(
    (item) => {
      const id = getFoodId(item);
      if (!id) return 0;
      return cart
        .filter((entry) => getFoodId(entry.item) === id)
        .reduce((sum, entry) => sum + entry.quantity, 0);
    },
    [cart]
  );

  const addToCart = useCallback(
    (item, qtyToAdd = 1, options = {}) => {
      const id = getFoodId(item);
      const safeQty = Math.max(1, Number(qtyToAdd) || 1);
      if (!id || item?.isAvailable === false) return { ok: false };

      const newHotelId = getFoodHotelId(item);
      const newHotelName = getFoodHotelName(item);
      const selectedAddons = Array.isArray(options?.selectedAddons) ? options.selectedAddons : [];
      const specialInstructions = String(options?.specialInstructions || '').trim();

      if (cart.length > 0) {
        const existingHotelId = getFoodHotelId(cart[0].item);
        const existingHotelName = getFoodHotelName(cart[0].item);
        if (existingHotelId && newHotelId && existingHotelId !== newHotelId) {
          Alert.alert(
            'Replace cart items?',
            `Your cart currently contains food from ${existingHotelName}. You can only order food from one hotel at a time. Clear your cart to add ${item.name} from ${newHotelName}?`,
            [
              { text: 'Keep Current', style: 'cancel' },
              {
                text: 'Clear & Add',
                style: 'destructive',
                onPress: () =>
                  setCart([{ item, quantity: safeQty, selectedAddons, specialInstructions }]),
              },
            ]
          );
          return { ok: false, conflict: true };
        }
      }

      setCart((prev) => {
        const existingIndex = prev.findIndex((entry) => getFoodId(entry.item) === id);
        if (existingIndex !== -1) {
          return prev.map((entry, idx) =>
            idx === existingIndex
              ? {
                  ...entry,
                  quantity: entry.quantity + safeQty,
                  selectedAddons: selectedAddons.length > 0 ? selectedAddons : (entry.selectedAddons || []),
                  specialInstructions: specialInstructions || entry.specialInstructions || '',
                }
              : entry
          );
        }
        return [...prev, { item, quantity: safeQty, selectedAddons, specialInstructions }];
      });

      return { ok: true };
    },
    [cart]
  );

  const updateCartQuantity = useCallback((item, delta) => {
    const id = getFoodId(item);
    if (!id) return;
    setCart((prev) =>
      prev
        .map((entry) =>
          getFoodId(entry.item) === id
            ? { ...entry, quantity: entry.quantity + delta }
            : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  }, []);

  const removeFromCart = useCallback((item) => {
    const id = getFoodId(item);
    if (!id) return;
    setCart((prev) => prev.filter((entry) => getFoodId(entry.item) !== id));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const cartCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart]
  );

  const cartOriginalSubtotal = useMemo(
    () => Math.round(cart.reduce((sum, entry) => sum + getEntryOriginalUnitPrice(entry) * entry.quantity, 0) * 100) / 100,
    [cart]
  );

  const cartTotal = useMemo(
    () => Math.round(cart.reduce((sum, entry) => sum + getEntryUnitPrice(entry) * entry.quantity, 0) * 100) / 100,
    [cart]
  );

  const cartDiscountTotal = useMemo(
    () => Math.max(0, Math.round((cartOriginalSubtotal - cartTotal) * 100) / 100),
    [cartOriginalSubtotal, cartTotal]
  );

  const cartHotelName = cart.length > 0 ? getFoodHotelName(cart[0].item) : null;

  const value = useMemo(
    () => ({
      cart,
      cartCount,
      cartOriginalSubtotal,
      cartDiscountTotal,
      cartTotal,
      cartHotelName,
      getCartQuantity,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
    }),
    [cart, cartCount, cartOriginalSubtotal, cartDiscountTotal, cartTotal, cartHotelName, getCartQuantity, addToCart, updateCartQuantity, removeFromCart, clearCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
}
