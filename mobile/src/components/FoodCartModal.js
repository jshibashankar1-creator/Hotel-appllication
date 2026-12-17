import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Image,
  SafeAreaView,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useCart, getFoodId, getEntryUnitPrice } from '../context/CartContext';

const FOOD_ORANGE = '#FF6A00';

function CartThumbnail({ uri, isDark }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View style={[styles.thumb, styles.thumbPlaceholder, { backgroundColor: isDark ? '#0F172A' : '#FFF7ED' }]}>
        <Ionicons name="restaurant-outline" size={22} color={FOOD_ORANGE} />
      </View>
    );
  }
  return <Image source={{ uri }} style={styles.thumb} onError={() => setFailed(true)} />;
}

export default function FoodCartModal({ visible, onClose, onProceedToCheckout }) {
  const { isDark } = useTheme();
  const {
    cart,
    cartCount,
    cartOriginalSubtotal,
    cartDiscountTotal,
    cartTotal,
    cartHotelName,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
  } = useCart();

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

        {/* Header */}
        <View style={[styles.header, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#EDF2F7' }]}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn} accessibilityLabel="Close cart">
            <Ionicons name="arrow-back" size={21} color={isDark ? '#F8FAFC' : '#1E293B'} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
            Food Cart ({cartCount})
          </Text>
          {cart.length > 0 ? (
            <TouchableOpacity onPress={clearCart} style={styles.headerBtn} accessibilityLabel="Clear cart">
              <Ionicons name="trash-outline" size={20} color="#DC2626" />
            </TouchableOpacity>
          ) : (
            <View style={{ width: 38 }} />
          )}
        </View>

        {cart.length === 0 ? (
          <View style={styles.emptyBox}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="cart-outline" size={44} color={FOOD_ORANGE} />
            </View>
            <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
              Your food cart is empty
            </Text>
            <Text style={styles.emptySub}>
              Explore dishes from our partner hotels and tap Add to start an order.
            </Text>
            <TouchableOpacity style={styles.browseBtn} onPress={onClose} activeOpacity={0.9}>
              <Text style={styles.browseBtnText}>Browse Food Menu</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              {/* Hotel Banner */}
              {cartHotelName ? (
                <View style={[styles.hotelBar, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                  <Ionicons name="business-outline" size={16} color={FOOD_ORANGE} style={{ marginRight: 8 }} />
                  <Text style={[styles.hotelBarText, { color: isDark ? '#F8FAFC' : '#1E293B' }]} numberOfLines={1}>
                    {cartHotelName}
                  </Text>
                </View>
              ) : null}

              {/* Cart Items */}
              {cart.map((entry) => {
                const { item, quantity, selectedAddons = [], specialInstructions = '' } = entry;
                const id = getFoodId(item);
                const unitPrice = getEntryUnitPrice(entry);
                const lineTotal = unitPrice * quantity;
                const thumbUri = item.image || item.image_url;

                return (
                  <View
                    key={id}
                    style={[
                      styles.itemCard,
                      {
                        backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                        borderColor: isDark ? '#334155' : '#EDF2F7',
                      },
                    ]}
                  >
                    <CartThumbnail uri={thumbUri} isDark={isDark} />

                    <View style={styles.itemBody}>
                      <View style={styles.itemTopRow}>
                        <Text style={[styles.itemName, { color: isDark ? '#F8FAFC' : '#1E293B' }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <TouchableOpacity
                          onPress={() => removeFromCart(item)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel={`Remove ${item.name}`}
                        >
                          <Ionicons name="close-circle-outline" size={20} color="#94A3B8" />
                        </TouchableOpacity>
                      </View>

                      <Text style={styles.itemUnitPrice}>₹{unitPrice} each</Text>

                      {selectedAddons.length > 0 ? (
                        <Text style={styles.addonsText} numberOfLines={2}>
                          Add-ons: {selectedAddons.map((a) => `${a.name} (+₹${a.price || 0})`).join(', ')}
                        </Text>
                      ) : null}

                      {specialInstructions ? (
                        <Text style={styles.instructionsText} numberOfLines={1}>
                          Note: {specialInstructions}
                        </Text>
                      ) : null}

                      <View style={styles.itemBottomRow}>
                        <Text style={styles.lineTotal}>₹{lineTotal}</Text>

                        <View style={styles.stepper}>
                          <TouchableOpacity
                            style={styles.stepperBtn}
                            onPress={() => updateCartQuantity(item, -1)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Ionicons name="remove" size={15} color="#FFFFFF" />
                          </TouchableOpacity>
                          <Text style={styles.stepperQty}>{quantity}</Text>
                          <TouchableOpacity
                            style={styles.stepperBtn}
                            onPress={() => addToCart(item)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Ionicons name="add" size={15} color="#FFFFFF" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}

              {/* Price Details */}
              <View style={[styles.priceCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Text style={[styles.priceTitle, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
                  Price Details
                </Text>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>Item Subtotal ({cartCount} {cartCount === 1 ? 'item' : 'items'})</Text>
                  <Text style={[styles.priceValue, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>₹{cartOriginalSubtotal}</Text>
                </View>
                {cartDiscountTotal > 0 ? (
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceLabel, { color: '#16A34A', fontWeight: '700' }]}>Offer Discount</Text>
                    <Text style={[styles.priceValue, { color: '#16A34A', fontWeight: '700' }]}>-₹{cartDiscountTotal}</Text>
                  </View>
                ) : null}
                <View style={[styles.priceRow, styles.totalRow, { borderTopColor: isDark ? '#334155' : '#F1F5F9' }]}>
                  <Text style={[styles.totalLabel, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>Total Amount</Text>
                  <Text style={styles.totalValue}>₹{cartTotal}</Text>
                </View>
              </View>
            </ScrollView>

            {/* Fixed Bottom Orange Place Order Button */}
            <View style={[styles.footer, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderTopColor: isDark ? '#334155' : '#EDF2F7' }]}>
              <View style={styles.footerTotalCol}>
                <Text style={styles.footerSub}>Total</Text>
                <Text style={styles.footerPrice}>₹{cartTotal}</Text>
              </View>
              <TouchableOpacity
                style={styles.placeOrderBtn}
                onPress={onProceedToCheckout}
                activeOpacity={0.9}
              >
                <Text style={styles.placeOrderText}>Place Order</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 8 }} />
              </TouchableOpacity>
            </View>
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyIconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', marginBottom: 6 },
  emptySub: { fontSize: 14, color: '#64748B', textAlign: 'center', marginBottom: 22 },
  browseBtn: { backgroundColor: FOOD_ORANGE, paddingHorizontal: 24, paddingVertical: 13, borderRadius: 14 },
  browseBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  scrollContent: { padding: 16, paddingBottom: 110, gap: 12 },
  hotelBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  hotelBarText: { fontSize: 14, fontWeight: '700', flex: 1 },
  itemCard: {
    flexDirection: 'row',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
  },
  thumb: { width: 76, height: 76, borderRadius: 12, resizeMode: 'cover' },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  itemBody: { flex: 1 },
  itemTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemName: { fontSize: 15, fontWeight: '700', flex: 1 },
  itemUnitPrice: { fontSize: 12, color: '#64748B', fontWeight: '600', marginTop: 2 },
  addonsText: { fontSize: 11, color: FOOD_ORANGE, fontWeight: '600', marginTop: 3 },
  instructionsText: { fontSize: 11, color: '#64748B', fontStyle: 'italic', marginTop: 2 },
  itemBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  lineTotal: { fontSize: 16, fontWeight: '800', color: FOOD_ORANGE },
  stepper: {
    backgroundColor: FOOD_ORANGE,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 10,
  },
  stepperBtn: { padding: 2 },
  stepperQty: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', minWidth: 16, textAlign: 'center' },
  priceCard: { borderRadius: 16, padding: 16, borderWidth: 1, marginTop: 4 },
  priceTitle: { fontSize: 15, fontWeight: '800', marginBottom: 12 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  priceLabel: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  priceValue: { fontSize: 14, fontWeight: '700' },
  totalRow: { marginTop: 6, paddingTop: 12, borderTopWidth: 1, marginBottom: 0 },
  totalLabel: { fontSize: 15, fontWeight: '800' },
  totalValue: { fontSize: 18, fontWeight: '800', color: FOOD_ORANGE },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'android' ? 16 : 20,
    borderTopWidth: 1,
    gap: 14,
  },
  footerTotalCol: { flex: 1 },
  footerSub: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  footerPrice: { fontSize: 20, fontWeight: '800', color: FOOD_ORANGE },
  placeOrderBtn: {
    backgroundColor: FOOD_ORANGE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 15,
    borderRadius: 14,
    minWidth: 175,
    shadowColor: FOOD_ORANGE,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  placeOrderText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
