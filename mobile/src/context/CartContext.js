import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import { Alert } from 'react-native';

const CartContext = createContext(null);

export function getFoodId(item) {
  return String(item?._id || item?.id || '');
}

export function getFoodHotelId(item) {
  return String(item?.hotel_id || item?.hotel?.id || item?.hotel?._id || item?.hotel || '');
}

export function getFoodHotelName(item) {
  return item?.hotel?.name || item?.hotelName || 'Partner Hotel';
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState([]);

  const getCartQuantity = useCallback(
    (item) => {
      const id = getFoodId(item);
      if (!id) return 0;
      const found = cart.find((entry) => getFoodId(entry.item) === id);
      return found ? found.quantity : 0;
    },
    [cart]
  );

  const addToCart = useCallback(
    (item) => {
      const id = getFoodId(item);
      if (!id || item?.isAvailable === false) return { ok: false };

      const newHotelId = getFoodHotelId(item);
      const newHotelName = getFoodHotelName(item);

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
                onPress: () => setCart([{ item, quantity: 1 }]),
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
            idx === existingIndex ? { ...entry, quantity: entry.quantity + 1 } : entry
          );
        }
        return [...prev, { item, quantity: 1 }];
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

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const cartCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart]
  );

  const cartTotal = useMemo(
    () => cart.reduce((sum, entry) => sum + (Number(entry.item?.price) || 0) * entry.quantity, 0),
    [cart]
  );

  const cartHotelName = cart.length > 0 ? getFoodHotelName(cart[0].item) : null;

  const value = useMemo(
    () => ({
      cart,
      cartCount,
      cartTotal,
      cartHotelName,
      getCartQuantity,
      addToCart,
      updateCartQuantity,
      clearCart,
    }),
    [cart, cartCount, cartTotal, cartHotelName, getCartQuantity, addToCart, updateCartQuantity, clearCart]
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
