import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useCart, getFoodId, getFoodHotelId } from '../context/CartContext';
import { mobileApi } from '../services/api';

export default function FoodCheckoutScreen({ navigation }) {
  const { isDark } = useTheme();
  const { cart, cartCount, cartTotal, cartHotelName, clearCart } = useCart();

  const currentUser = mobileApi.currentUser || {};
  const [customerName, setCustomerName] = useState(currentUser.name || '');
  const [customerPhone, setCustomerPhone] = useState(currentUser.phone || '');
  const [orderType, setOrderType] = useState('room_delivery'); // 'room_delivery' | 'pickup'
  const [roomNumber, setRoomNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Stable idempotency key per checkout session to prevent duplicate orders on double-tap/retry
  const idempotencyKeyRef = useRef(`FD-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const hotelId = cart.length > 0 ? getFoodHotelId(cart[0].item) : null;
  const hotelName = cartHotelName || 'Partner Hotel';

  const handlePlaceOrder = async () => {
    if (submitting) return;

    if (cart.length === 0) {
      setErrorMsg('Your food cart is empty.');
      return;
    }

    if (!mobileApi.token) {
      Alert.alert(
        'Sign In Required',
        'Please sign in to place your food order.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign In', onPress: () => navigation.navigate('Login') },
        ]
      );
      return;
    }

    const trimmedName = customerName.trim();
    const trimmedPhone = customerPhone.trim();
    if (!trimmedName) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!trimmedPhone || trimmedPhone.replace(/\D/g, '').length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);

      const payload = {
        hotelId,
        customerName: trimmedName,
        customerPhone: trimmedPhone,
        orderType,
        deliveryDetails: {
          roomNumber: orderType === 'room_delivery' ? roomNumber.trim() : '',
          notes: notes.trim(),
        },
        items: cart.map(({ item, quantity }) => ({
          foodId: getFoodId(item),
          quantity,
        })),
        idempotencyKey: idempotencyKeyRef.current,
      };

      const res = await mobileApi.placeFoodOrder(payload);
      if (res && res.success && res.order) {
        clearCart();
        navigation.replace('FoodOrderSuccess', { order: res.order });
      } else {
        throw new Error(res?.message || 'Unable to place food order.');
      }
    } catch (err) {
      const msg = err.status ? `HTTP ${err.status}: ${err.message}` : (err.message || 'Network error while placing order.');
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#EDF2F7' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} activeOpacity={0.8}>
          <Ionicons name="arrow-back" size={20} color={isDark ? '#F8FAFC' : '#0C2340'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
          Food Checkout
        </Text>
        <View style={{ width: 38 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {cart.length === 0 ? (
            <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7', alignItems: 'center', paddingVertical: 36 }]}>
              <Ionicons name="cart-outline" size={44} color="#94A3B8" />
              <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                No items to checkout
              </Text>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.goBack()}>
                <Text style={styles.secondaryBtnText}>Back to Menu</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* Hotel Info */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <View style={styles.hotelRow}>
                  <View style={styles.hotelIconBox}>
                    <Ionicons name="business-outline" size={18} color="#007A8C" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.labelMuted}>Ordering from</Text>
                    <Text style={[styles.hotelName, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                      {hotelName}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Selected Items Summary */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  Order Summary ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                </Text>

                {cart.map(({ item, quantity }) => {
                  const id = getFoodId(item);
                  const unitPrice = Number(item.price) || 0;
                  return (
                    <View key={id} style={[styles.itemRow, { borderBottomColor: isDark ? '#334155' : '#F1F5F9' }]}>
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <Text style={[styles.itemName, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                          {item.name}
                        </Text>
                        <Text style={styles.itemMeta}>
                          ₹{unitPrice} × {quantity}
                        </Text>
                      </View>
                      <Text style={styles.itemTotal}>₹{unitPrice * quantity}</Text>
                    </View>
                  );
                })}

                <View style={styles.billRow}>
                  <Text style={[styles.billLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Subtotal</Text>
                  <Text style={[styles.billVal, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>₹{cartTotal}</Text>
                </View>
                <View style={[styles.billRow, { marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: isDark ? '#334155' : '#EDF2F7' }]}>
                  <Text style={[styles.totalLabel, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>Final Total</Text>
                  <Text style={styles.totalVal}>₹{cartTotal}</Text>
                </View>
              </View>

              {/* Order Type Selector */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  Delivery / Pickup Option
                </Text>
                <View style={styles.typeRow}>
                  <TouchableOpacity
                    style={[
                      styles.typePill,
                      orderType === 'room_delivery' ? styles.typePillActive : [styles.typePillInactive, { borderColor: isDark ? '#334155' : '#E2E8F0' }],
                    ]}
                    onPress={() => setOrderType('room_delivery')}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="bed-outline" size={16} color={orderType === 'room_delivery' ? '#FFFFFF' : '#007A8C'} style={{ marginRight: 6 }} />
                    <Text style={[styles.typeText, { color: orderType === 'room_delivery' ? '#FFFFFF' : (isDark ? '#F8FAFC' : '#0C2340') }]}>
                      Room Delivery
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.typePill,
                      orderType === 'pickup' ? styles.typePillActive : [styles.typePillInactive, { borderColor: isDark ? '#334155' : '#E2E8F0' }],
                    ]}
                    onPress={() => setOrderType('pickup')}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="bag-handle-outline" size={16} color={orderType === 'pickup' ? '#FFFFFF' : '#007A8C'} style={{ marginRight: 6 }} />
                    <Text style={[styles.typeText, { color: orderType === 'pickup' ? '#FFFFFF' : (isDark ? '#F8FAFC' : '#0C2340') }]}>
                      Pickup
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Customer & Delivery Details */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  Customer Details
                </Text>

                <Text style={styles.inputLabel}>Full Name *</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: isDark ? '#334155' : '#E2E8F0', color: isDark ? '#F8FAFC' : '#0C2340' }]}
                  placeholder="Enter your name"
                  placeholderTextColor="#94A3B8"
                  value={customerName}
                  onChangeText={setCustomerName}
                />

                <Text style={styles.inputLabel}>Mobile Number *</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: isDark ? '#334155' : '#E2E8F0', color: isDark ? '#F8FAFC' : '#0C2340' }]}
                  placeholder="10-digit mobile number"
                  placeholderTextColor="#94A3B8"
                  keyboardType="phone-pad"
                  value={customerPhone}
                  onChangeText={setCustomerPhone}
                />

                {orderType === 'room_delivery' ? (
                  <>
                    <Text style={styles.inputLabel}>Room Number (Optional)</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: isDark ? '#334155' : '#E2E8F0', color: isDark ? '#F8FAFC' : '#0C2340' }]}
                      placeholder="e.g., 204 or Reception"
                      placeholderTextColor="#94A3B8"
                      value={roomNumber}
                      onChangeText={setRoomNumber}
                    />
                  </>
                ) : null}

                <Text style={styles.inputLabel}>Special Instructions (Optional)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: isDark ? '#334155' : '#E2E8F0', color: isDark ? '#F8FAFC' : '#0C2340', minHeight: 64, textAlignVertical: 'top' }]}
                  placeholder="Less spicy, extra cutlery, etc."
                  placeholderTextColor="#94A3B8"
                  multiline
                  value={notes}
                  onChangeText={setNotes}
                />
              </View>

              {errorMsg ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={18} color="#B91C1C" style={{ marginRight: 8 }} />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                  <TouchableOpacity onPress={handlePlaceOrder} disabled={submitting}>
                    <Text style={styles.retryLink}>Retry</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>

        {cart.length > 0 ? (
          <View style={[styles.footer, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderTopColor: isDark ? '#334155' : '#EDF2F7' }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.footerLabel}>Total Payable</Text>
              <Text style={styles.footerAmount}>₹{cartTotal}</Text>
            </View>
            <TouchableOpacity
              style={[styles.placeOrderBtn, submitting && { opacity: 0.7 }]}
              onPress={handlePlaceOrder}
              disabled={submitting}
              activeOpacity={0.9}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Text style={styles.placeOrderText}>Place Order</Text>
                  <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" style={{ marginLeft: 6 }} />
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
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
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    fontFamily: 'serif',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 110,
    gap: 14,
  },
  card: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  hotelRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hotelIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelMuted: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  hotelName: { fontSize: 15, fontWeight: '800' },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 12, fontFamily: 'serif' },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  itemName: { fontSize: 14, fontWeight: '700' },
  itemMeta: { fontSize: 12, color: '#64748B', marginTop: 2 },
  itemTotal: { fontSize: 14, fontWeight: '800', color: '#007A8C' },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  billLabel: { fontSize: 13, fontWeight: '600' },
  billVal: { fontSize: 14, fontWeight: '700' },
  totalLabel: { fontSize: 15, fontWeight: '800' },
  totalVal: { fontSize: 18, fontWeight: '800', color: '#007A8C' },
  typeRow: { flexDirection: 'row', gap: 10 },
  typePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 14,
  },
  typePillActive: { backgroundColor: '#007A8C' },
  typePillInactive: { borderWidth: 1 },
  typeText: { fontSize: 13, fontWeight: '700' },
  inputLabel: { fontSize: 12, fontWeight: '600', color: '#64748B', marginBottom: 6, marginTop: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    fontSize: 14,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: { flex: 1, color: '#B91C1C', fontSize: 13, fontWeight: '600' },
  retryLink: { color: '#007A8C', fontSize: 13, fontWeight: '800', marginLeft: 8 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    gap: 12,
  },
  footerLabel: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  footerAmount: { fontSize: 20, fontWeight: '800', color: '#007A8C' },
  placeOrderBtn: {
    backgroundColor: '#007A8C',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 14,
    minWidth: 160,
  },
  placeOrderText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginTop: 12, marginBottom: 14 },
  secondaryBtn: { backgroundColor: '#007A8C', paddingHorizontal: 20, paddingVertical: 11, borderRadius: 12 },
  secondaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
