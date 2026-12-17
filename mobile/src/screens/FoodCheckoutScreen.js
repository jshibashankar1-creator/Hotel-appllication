import React, { useState, useRef, useEffect, useCallback } from 'react';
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
  const { cart, cartCount, cartOriginalSubtotal, cartDiscountTotal, cartTotal, cartHotelName, clearCart } = useCart();

  const currentUser = mobileApi.currentUser || {};
  const [customerName, setCustomerName] = useState(currentUser.name || '');
  const [customerPhone, setCustomerPhone] = useState(currentUser.phone || '');
  const [orderType, setOrderType] = useState('room_delivery'); // 'room_delivery' | 'pickup'
  const [roomNumber, setRoomNumber] = useState('');
  const [notes, setNotes] = useState('');

  // Payment method state: 'RAZORPAY' | 'ROOM_BILL'
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('RAZORPAY');
  const [checkingEligibility, setCheckingEligibility] = useState(false);
  const [roomBillEligible, setRoomBillEligible] = useState(false);
  const [eligibilityReason, setEligibilityReason] = useState(null);
  const [activeStay, setActiveStay] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [paymentInProgress, setPaymentInProgress] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Stable idempotency key per checkout session to prevent duplicate orders on double-tap/retry
  const idempotencyKeyRef = useRef(`FD-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const submissionLockRef = useRef(false);
  const paymentInProgressRef = useRef(false);

  const hotelId = cart.length > 0 ? getFoodHotelId(cart[0].item) : null;
  const hotelName = cartHotelName || 'Partner Hotel';
  const isBusy = submitting || paymentInProgress;

  const updatePaymentInProgress = (inProgress) => {
    paymentInProgressRef.current = inProgress;
    setPaymentInProgress(inProgress);
  };

  const showCheckoutError = (title, message) => {
    setErrorMsg(message);
    Alert.alert(title, message);
  };

  const checkPaymentOptions = useCallback(async () => {
    if (!hotelId || !mobileApi.token) {
      setRoomBillEligible(false);
      setActiveStay(null);
      setSelectedPaymentMethod('RAZORPAY');
      return;
    }

    try {
      setCheckingEligibility(true);
      const res = await mobileApi.getFoodPaymentOptions(hotelId);
      if (res && res.success) {
        const eligible = Boolean(res.roomBillEligible);
        setRoomBillEligible(eligible);
        setEligibilityReason(res.reason || null);
        setActiveStay(res.activeStay || null);
        if (!eligible) {
          setSelectedPaymentMethod('RAZORPAY');
        } else if (res.activeStay?.roomName && !roomNumber) {
          setRoomNumber(res.activeStay.roomName);
        }
      }
    } catch (err) {
      console.warn('[FoodCheckout] Payment eligibility check failed:', err.message);
      setRoomBillEligible(false);
      setSelectedPaymentMethod('RAZORPAY');
    } finally {
      setCheckingEligibility(false);
    }
  }, [hotelId]);

  useEffect(() => {
    checkPaymentOptions();
    const unsubscribe = navigation.addListener('focus', () => {
      checkPaymentOptions();
    });
    return unsubscribe;
  }, [navigation, checkPaymentOptions]);

  const openRazorpayCheckout = async (orderRes, trimmedName, trimmedPhone) => {
    if (!orderRes?.key_id || !orderRes?.order_id) {
      throw new Error('Razorpay payment gateway is not configured on the server.');
    }

    if (__DEV__) {
      console.log('[FoodCheckout] Initializing Razorpay payment', {
        platform: Platform.OS,
        hasKeyId: Boolean(orderRes.key_id),
        hasOrderId: Boolean(orderRes.order_id),
        amountPaise: orderRes.amount_paise || Math.round(cartTotal * 100),
      });
    }

    const rzpOptions = {
      description: `Food Order at ${hotelName}`,
      currency: orderRes.currency || 'INR',
      key: orderRes.key_id,
      amount: orderRes.amount_paise || Math.round(cartTotal * 100),
      name: 'Bengal Stay · HotelHub',
      order_id: orderRes.order_id,
      prefill: {
        email: currentUser.email || 'guest@bengalstay.com',
        contact: trimmedPhone,
        name: trimmedName,
      },
      theme: { color: '#FF6A00' },
    };

    const verifyAndComplete = async (rzpResponse) => {
      try {
        if (__DEV__) {
          console.log('[FoodCheckout] Razorpay payment received; starting server verification.', {
            hasOrderId: Boolean(rzpResponse?.razorpay_order_id),
            hasPaymentId: Boolean(rzpResponse?.razorpay_payment_id),
            hasSignature: Boolean(rzpResponse?.razorpay_signature),
          });
        }
        const verifyRes = await mobileApi.verifyFoodRazorpayPayment({
          razorpay_order_id: rzpResponse.razorpay_order_id,
          razorpay_payment_id: rzpResponse.razorpay_payment_id,
          razorpay_signature: rzpResponse.razorpay_signature,
          foodOrderId: orderRes.foodOrderId,
        });
        if (verifyRes && verifyRes.success && verifyRes.order) {
          if (__DEV__) {
            console.log('[FoodCheckout] Payment verified successfully; order can be completed.', {
              orderId: verifyRes.order.orderId || orderRes.foodOrderId,
              paymentStatus: verifyRes.order.paymentStatus,
            });
          }
          clearCart();
          navigation.replace('FoodOrderSuccess', { order: verifyRes.order });
        } else {
          throw new Error(verifyRes?.message || 'Payment verification failed.');
        }
      } catch (verErr) {
        const msg = verErr.status ? `HTTP ${verErr.status}: ${verErr.message}` : verErr.message;
        if (__DEV__) {
          console.error('[FoodCheckout] Payment verification error caught:', {
            status: verErr.status || null,
            message: verErr.message,
            response: verErr.data || null,
          });
        }
        showCheckoutError('Payment verification failed', msg || 'Payment verification failed.');
      } finally {
        updatePaymentInProgress(false);
        setSubmitting(false);
      }
    };

    if (Platform.OS === 'web') {
      await new Promise((resolve, reject) => {
        if (window.Razorpay) return resolve();
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.onload = () => (window.Razorpay ? resolve() : reject(new Error('Razorpay SDK unavailable.')));
        script.onerror = () => reject(new Error('Failed to load Razorpay SDK.'));
        document.body.appendChild(script);
      });

      const rzp = new window.Razorpay({
        ...rzpOptions,
        handler: verifyAndComplete,
        modal: {
          ondismiss: () => {
            showCheckoutError('Payment cancelled', 'Payment was cancelled. You can retry whenever ready.');
            updatePaymentInProgress(false);
          },
        },
      });
      rzp.on('payment.failed', (resp) => {
        const message = resp.error?.description || 'Razorpay payment failed. Please try again.';
        if (__DEV__) {
          console.error('[FoodCheckout] Razorpay payment failed:', resp.error || resp);
        }
        showCheckoutError('Payment failed', message);
        updatePaymentInProgress(false);
      });
      if (__DEV__) console.log('[FoodCheckout] Opening web Razorpay checkout.');
      updatePaymentInProgress(true);
      rzp.open();
      return true;
    }

    let RazorpayCheckout;
    try {
      RazorpayCheckout = require('react-native-razorpay').default || require('react-native-razorpay');
    } catch {
      throw new Error('Native Razorpay module is unavailable in this build.');
    }

    if (!RazorpayCheckout || typeof RazorpayCheckout.open !== 'function') {
      throw new Error('Razorpay checkout is not available on this device.');
    }

    if (__DEV__) console.log('[FoodCheckout] Opening native Razorpay checkout.');
    updatePaymentInProgress(true);
    try {
      const rzpResponse = await RazorpayCheckout.open(rzpOptions);
      await verifyAndComplete(rzpResponse);
    } catch (rzpErr) {
      const cancelled = rzpErr?.code === 0 || String(rzpErr?.description || rzpErr?.message || '').toLowerCase().includes('cancel');
      throw new Error(
        cancelled
          ? 'Payment was cancelled. Your order was not charged.'
          : (rzpErr?.description || rzpErr?.message || 'Razorpay payment failed. Please retry.')
      );
    }
    return false;
  };

  const handlePlaceOrder = async () => {
    if (__DEV__) {
      console.log('[FoodCheckout] Pay & Place Order pressed.', {
        cartCount,
        paymentMethod: selectedPaymentMethod,
        submitting,
        paymentInProgress,
      });
    }

    if (submissionLockRef.current || paymentInProgressRef.current) {
      if (__DEV__) console.info('[FoodCheckout] Ignoring duplicate checkout submission.');
      return;
    }

    submissionLockRef.current = true;
    setErrorMsg(null);
    let keepPaymentInProgress = false;

    try {
      let validationError = null;
      if (cart.length === 0) {
        validationError = 'Your food cart is empty.';
      } else if (!mobileApi.token) {
        if (__DEV__) console.warn('[FoodCheckout] Validation failed: customer is not signed in.');
        Alert.alert(
          'Sign In Required',
          'Please sign in to place your food order.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign In', onPress: () => navigation.navigate('Login') },
          ]
        );
        return;
      } else if (!hotelId) {
        validationError = 'The selected food items are missing a hotel. Return to the menu and add the items again.';
      } else if (cart.some(({ item, quantity }) => (
        !getFoodId(item) || !Number.isInteger(Number(quantity)) || Number(quantity) < 1
      ))) {
        validationError = 'A cart item is missing a valid food item or quantity. Please update your cart and try again.';
      }

      const trimmedName = customerName.trim();
      const trimmedPhone = customerPhone.trim();
      const phoneDigits = trimmedPhone.replace(/\D/g, '');
      if (!validationError && !trimmedName) {
        validationError = 'Please enter your full name.';
      } else if (!validationError && phoneDigits.length < 10) {
        validationError = 'Please enter a valid mobile number with at least 10 digits.';
      } else if (!validationError && selectedPaymentMethod === 'ROOM_BILL' && !roomBillEligible) {
        validationError = 'Room Bill is no longer available for this stay. Select Pay Online or refresh payment options.';
      } else if (!validationError && !['RAZORPAY', 'ROOM_BILL'].includes(selectedPaymentMethod)) {
        validationError = 'Please select a valid payment method.';
      }

      if (validationError) {
        if (__DEV__) console.warn('[FoodCheckout] Validation failed:', validationError);
        showCheckoutError('Check your checkout details', validationError);
        return;
      }

      const basePayload = {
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

      if (__DEV__) {
        console.log('[FoodCheckout] Validation passed; checkout payload ready.', {
          hotelId: basePayload.hotelId,
          customerNameProvided: Boolean(basePayload.customerName),
          customerPhoneDigitCount: phoneDigits.length,
          orderType: basePayload.orderType,
          paymentMethod: selectedPaymentMethod,
          items: basePayload.items,
          roomNumberProvided: Boolean(basePayload.deliveryDetails.roomNumber),
          notesProvided: Boolean(basePayload.deliveryDetails.notes),
          authenticated: Boolean(mobileApi.token),
        });
      }

      setSubmitting(true);

      if (selectedPaymentMethod === 'ROOM_BILL') {
        if (__DEV__) console.log('[FoodCheckout] Starting room-bill order request.');
        const res = await mobileApi.placeFoodRoomBillOrder(basePayload);
        if (res && res.success && res.order) {
          clearCart();
          navigation.replace('FoodOrderSuccess', {
            order: res.order,
            roomBill: res.roomBill,
          });
        } else {
          if (__DEV__) {
            console.error('[FoodCheckout] Room-bill order response was unsuccessful:', {
              success: res?.success,
              message: res?.message || null,
              orderId: res?.order?.orderId || null,
            });
          }
          throw new Error(res?.message || 'Unable to add food order to room bill.');
        }
        return;
      }

      // RAZORPAY flow
      if (__DEV__) console.log('[FoodCheckout] Starting Razorpay order-creation request.');
      const orderRes = await mobileApi.createFoodRazorpayOrder(basePayload);
      if (__DEV__) {
        console.log('[FoodCheckout] Razorpay order-creation result:', {
          success: Boolean(orderRes?.success),
          alreadyPaid: Boolean(orderRes?.alreadyPaid),
          hasOrderId: Boolean(orderRes?.order_id),
          foodOrderId: orderRes?.foodOrderId || null,
          amountPaise: orderRes?.amount_paise || null,
        });
      }
      if (orderRes && orderRes.alreadyPaid && orderRes.order) {
        clearCart();
        navigation.replace('FoodOrderSuccess', { order: orderRes.order });
        return;
      }
      if (!orderRes || !orderRes.success) {
        throw new Error(orderRes?.message || 'Failed to initialize Razorpay order.');
      }

      keepPaymentInProgress = await openRazorpayCheckout(orderRes, trimmedName, trimmedPhone);
    } catch (err) {
      const msg = err.status
        ? `HTTP ${err.status}: ${err.message}`
        : (err.message || 'Network error while placing order.');
      if (__DEV__) {
        console.error('[FoodCheckout] Error caught while placing order or initiating payment:', {
          status: err.status || null,
          message: err.message,
          response: err.data || null,
        });
      }
      showCheckoutError('Unable to place order', msg);
      updatePaymentInProgress(false);
    } finally {
      setSubmitting(false);
      submissionLockRef.current = false;
      if (!keepPaymentInProgress) updatePaymentInProgress(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#FFE8D6' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} activeOpacity={0.8}>
          <Ionicons name="arrow-back" size={20} color={isDark ? '#F8FAFC' : '#1A1A2E'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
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
            <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6', alignItems: 'center', paddingVertical: 36 }]}>
              <Ionicons name="cart-outline" size={44} color="#94A3B8" />
              <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                No items to checkout
              </Text>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.goBack()}>
                <Text style={styles.secondaryBtnText}>Back to Menu</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* Hotel Info */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
                <View style={styles.hotelRow}>
                  <View style={styles.hotelIconBox}>
                    <Ionicons name="business-outline" size={18} color="#FF6A00" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.labelMuted}>Ordering from</Text>
                    <Text style={[styles.hotelName, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                      {hotelName}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Selected Items Summary */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Order Summary ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                </Text>

                {cart.map(({ item, quantity, selectedAddons }) => {
                  const id = getFoodId(item);
                  const addonsSum = Array.isArray(selectedAddons)
                    ? selectedAddons.reduce((s, a) => s + (Number(a?.price) || 0), 0)
                    : 0;
                  const origUnit = (Number(item.originalPrice ?? item.price) || 0) + addonsSum;
                  const unitPrice = (Number(item.discountedPrice ?? item.price) || 0) + addonsSum;
                  const hasItemDiscount = Number(item.discountPercentage) > 0 && origUnit > unitPrice;
                  return (
                    <View key={id} style={[styles.itemRow, { borderBottomColor: isDark ? '#334155' : '#F1F5F9' }]}>
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <Text style={[styles.itemName, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                          {item.name}
                        </Text>
                        <Text style={styles.itemMeta}>
                          {hasItemDiscount ? `₹${origUnit} → ` : ''}₹{unitPrice} × {quantity}
                          {hasItemDiscount ? ` (${item.discountPercentage}% OFF)` : ''}
                        </Text>
                      </View>
                      <Text style={styles.itemTotal}>₹{Math.round(unitPrice * quantity * 100) / 100}</Text>
                    </View>
                  );
                })}

                <View style={styles.billRow}>
                  <Text style={[styles.billLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Item Subtotal</Text>
                  <Text style={[styles.billVal, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>₹{cartOriginalSubtotal}</Text>
                </View>
                {cartDiscountTotal > 0 ? (
                  <View style={styles.billRow}>
                    <Text style={[styles.billLabel, { color: '#16A34A', fontWeight: '700' }]}>Offer Discount</Text>
                    <Text style={[styles.billVal, { color: '#16A34A', fontWeight: '700' }]}>-₹{cartDiscountTotal}</Text>
                  </View>
                ) : null}
                <View style={[styles.billRow, { marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: isDark ? '#334155' : '#FFE8D6' }]}>
                  <Text style={[styles.totalLabel, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>Final Total</Text>
                  <Text style={styles.totalVal}>₹{cartTotal}</Text>
                </View>
              </View>

              {/* Order Type Selector */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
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
                    <Ionicons name="bed-outline" size={16} color={orderType === 'room_delivery' ? '#FFFFFF' : '#FF6A00'} style={{ marginRight: 6 }} />
                    <Text style={[styles.typeText, { color: orderType === 'room_delivery' ? '#FFFFFF' : (isDark ? '#F8FAFC' : '#1A1A2E') }]}>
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
                    <Ionicons name="bag-handle-outline" size={16} color={orderType === 'pickup' ? '#FFFFFF' : '#FF6A00'} style={{ marginRight: 6 }} />
                    <Text style={[styles.typeText, { color: orderType === 'pickup' ? '#FFFFFF' : (isDark ? '#F8FAFC' : '#1A1A2E') }]}>
                      Pickup
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Customer & Delivery Details */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Customer Details
                </Text>

                <Text style={styles.inputLabel}>Full Name *</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#E2E8F0', color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                  placeholder="Enter your name"
                  placeholderTextColor="#94A3B8"
                  value={customerName}
                  onChangeText={setCustomerName}
                />

                <Text style={styles.inputLabel}>Mobile Number *</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#E2E8F0', color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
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
                      style={[styles.input, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#E2E8F0', color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                      placeholder="e.g., 204 or Reception"
                      placeholderTextColor="#94A3B8"
                      value={roomNumber}
                      onChangeText={setRoomNumber}
                    />
                  </>
                ) : null}

                <Text style={styles.inputLabel}>Special Instructions (Optional)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#E2E8F0', color: isDark ? '#F8FAFC' : '#1A1A2E', minHeight: 64, textAlignVertical: 'top' }]}
                  placeholder="Less spicy, extra cutlery, etc."
                  placeholderTextColor="#94A3B8"
                  multiline
                  value={notes}
                  onChangeText={setNotes}
                />
              </View>

              {/* Payment Method Selection */}
              <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
                <View style={styles.paymentHeaderRow}>
                  <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E', marginBottom: 0 }]}>
                    Payment Method
                  </Text>
                  {checkingEligibility ? (
                    <ActivityIndicator size="small" color="#007A8C" />
                  ) : null}
                </View>

                {/* Pay Online – Razorpay (Default & Always Available) */}
                <TouchableOpacity
                  style={[
                    styles.paymentOption,
                    selectedPaymentMethod === 'RAZORPAY'
                      ? styles.paymentOptionActive
                      : { borderColor: isDark ? '#334155' : '#E2E8F0' },
                  ]}
                  onPress={() => setSelectedPaymentMethod('RAZORPAY')}
                  activeOpacity={0.85}
                >
                  <View style={styles.paymentIconBox}>
                    <Ionicons name="card-outline" size={20} color="#FF6A00" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.paymentTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                      Pay Online · Razorpay
                    </Text>
                    <Text style={styles.paymentSubtitle}>
                      UPI, Credit/Debit Cards, Net Banking & Wallets
                    </Text>
                  </View>
                  <Ionicons
                    name={selectedPaymentMethod === 'RAZORPAY' ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color="#FF6A00"
                  />
                </TouchableOpacity>

                {/* Add to Room Bill (Only when backend confirms same-hotel active stay) */}
                {roomBillEligible ? (
                  <TouchableOpacity
                    style={[
                      styles.paymentOption,
                      { marginTop: 10 },
                      selectedPaymentMethod === 'ROOM_BILL'
                        ? styles.paymentOptionActive
                        : { borderColor: isDark ? '#334155' : '#E2E8F0' },
                    ]}
                    onPress={() => setSelectedPaymentMethod('ROOM_BILL')}
                    activeOpacity={0.85}
                  >
                    <View style={styles.paymentIconBox}>
                      <Ionicons name="receipt-outline" size={20} color="#FF6A00" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.paymentTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                        Add to Room Bill
                      </Text>
                      <Text style={styles.paymentSubtitle}>
                        Stay #{activeStay?.bookingCode || 'Active'} · {activeStay?.roomName || 'Assigned Room'} (Due at checkout)
                      </Text>
                    </View>
                    <Ionicons
                      name={selectedPaymentMethod === 'ROOM_BILL' ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color="#FF6A00"
                    />
                  </TouchableOpacity>
                ) : eligibilityReason && mobileApi.token ? (
                  <Text style={styles.eligibilityHint}>
                    Room Bill unavailable: {eligibilityReason}
                  </Text>
                ) : null}
              </View>

              {errorMsg ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={18} color="#B91C1C" style={{ marginRight: 8 }} />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                  <TouchableOpacity onPress={handlePlaceOrder} disabled={isBusy}>
                    <Text style={styles.retryLink}>Retry</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>

        {cart.length > 0 ? (
          <View style={[styles.footer, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderTopColor: isDark ? '#334155' : '#FFE8D6' }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.footerLabel}>
                {selectedPaymentMethod === 'ROOM_BILL' ? 'Add to Room Bill' : 'Pay via Razorpay'}
              </Text>
              <Text style={styles.footerAmount}>₹{cartTotal}</Text>
            </View>
            <TouchableOpacity
              style={[styles.placeOrderBtn, isBusy && { opacity: 0.7 }]}
              onPress={handlePlaceOrder}
              disabled={isBusy}
              activeOpacity={0.9}
            >
              {isBusy ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Text style={styles.placeOrderText}>
                    {selectedPaymentMethod === 'ROOM_BILL' ? 'Place Order' : 'Pay & Place Order'}
                  </Text>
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
    shadowColor: '#1A1A2E',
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
    backgroundColor: '#FFF7ED',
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
  itemTotal: { fontSize: 14, fontWeight: '800', color: '#FF6A00' },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  billLabel: { fontSize: 13, fontWeight: '600' },
  billVal: { fontSize: 14, fontWeight: '700' },
  totalLabel: { fontSize: 15, fontWeight: '800' },
  totalVal: { fontSize: 18, fontWeight: '800', color: '#FF6A00' },
  typeRow: { flexDirection: 'row', gap: 10 },
  typePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 14,
  },
  typePillActive: { backgroundColor: '#FF6A00' },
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
  paymentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  paymentOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 12,
  },
  paymentOptionActive: {
    borderColor: '#FF6A00',
    backgroundColor: 'rgba(255, 106, 0, 0.06)',
  },
  paymentIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paymentTitle: { fontSize: 14, fontWeight: '700' },
  paymentSubtitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  eligibilityHint: { fontSize: 11, color: '#64748B', marginTop: 10, fontStyle: 'italic' },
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
  retryLink: { color: '#FF6A00', fontSize: 13, fontWeight: '800', marginLeft: 8 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    gap: 12,
  },
  footerLabel: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  footerAmount: { fontSize: 20, fontWeight: '800', color: '#FF6A00' },
  placeOrderBtn: {
    backgroundColor: '#FF6A00',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 14,
    minWidth: 170,
  },
  placeOrderText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginTop: 12, marginBottom: 14 },
  secondaryBtn: { backgroundColor: '#FF6A00', paddingHorizontal: 20, paddingVertical: 11, borderRadius: 12 },
  secondaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
