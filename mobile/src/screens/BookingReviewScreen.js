import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StatusBar,
  Image,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';

/**
 * Formats date string safely without timezone conversion shift
 */
function formatDisplayDate(dateStr) {
  if (!dateStr) return '';
  if (typeof dateStr === 'string' && !dateStr.includes('T') && !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }
  try {
    const raw = String(dateStr).split('T')[0];
    const parts = raw.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      return d.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

export default function BookingReviewScreen({ route, navigation }) {
  const { isDark } = useTheme();

  const hotel = route.params?.hotel;
  const initialRoom = route.params?.selectedRoom || route.params?.room || (hotel?.rooms && hotel?.rooms[0]);
  const [liveRoom, setLiveRoom] = useState(initialRoom);

  useEffect(() => {
    setLiveRoom(initialRoom);
  }, [initialRoom?.id]);

  useEffect(() => {
    let active = true;
    if (!hotel?.id) return () => {};
    mobileApi
      .getHotelDetails(hotel.id)
      .then((res) => {
        if (!active || !res?.success || !Array.isArray(res?.hotel?.rooms)) return;
        const matched = res.hotel.rooms.find(
          (r) =>
            (initialRoom?.id && String(r.id) === String(initialRoom.id)) ||
            (initialRoom?.room_name && r.room_name === initialRoom.room_name)
        );
        if (matched) {
          setLiveRoom(matched);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hotel?.id, initialRoom?.id]);

  const room = liveRoom || initialRoom;

  const parsedBookingCheckIn = route.params?.bookingDates?.checkInDate
    ? new Date(route.params.bookingDates.checkInDate)
    : null;
  const parsedBookingCheckOut = route.params?.bookingDates?.checkOutDate
    ? new Date(route.params.bookingDates.checkOutDate)
    : null;
  const rawCheckIn =
    route.params?.checkInDate ||
    route.params?.formattedCheckIn ||
    (parsedBookingCheckIn && !Number.isNaN(parsedBookingCheckIn.getTime())
      ? parsedBookingCheckIn.toISOString().slice(0, 10)
      : '2026-09-22');
  const rawCheckOut =
    route.params?.checkOutDate ||
    route.params?.formattedCheckOut ||
    (parsedBookingCheckOut && !Number.isNaN(parsedBookingCheckOut.getTime())
      ? parsedBookingCheckOut.toISOString().slice(0, 10)
      : '2026-09-25');
  const isoCheckIn =
    route.params?.isoCheckIn ||
    (parsedBookingCheckIn && !Number.isNaN(parsedBookingCheckIn.getTime())
      ? parsedBookingCheckIn.toISOString().slice(0, 10)
      : '2026-09-22');
  const isoCheckOut =
    route.params?.isoCheckOut ||
    (parsedBookingCheckOut && !Number.isNaN(parsedBookingCheckOut.getTime())
      ? parsedBookingCheckOut.toISOString().slice(0, 10)
      : '2026-09-25');
  const guestsCount = route.params?.guestsCount || 2;
  const roomsCount = route.params?.roomsCount || 1;
  const nights = route.params?.nightsCount || 3;

  const displayCheckIn = formatDisplayDate(rawCheckIn);
  const displayCheckOut = formatDisplayDate(rawCheckOut);

  // Authenticated Patron Details
  const currentUser = mobileApi.currentUser || {};
  const [authUser, setAuthUser] = useState(mobileApi.currentUser || null);
  const [guestName, setGuestName] = useState(currentUser.name || '');
  const [guestEmail, setGuestEmail] = useState(currentUser.email || '');
  const [guestPhone, setGuestPhone] = useState(currentUser.phone || '');
  const [pickupRequired, setPickupRequired] = useState(false);
  const [pickupLocation, setPickupLocation] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    let active = true;
    const syncAuthenticatedUser = async () => {
      try {
        const session = await mobileApi.restoreSession();
        if (!active) return;

        let user = session?.user || mobileApi.currentUser;
        if (session?.token && (!user || !user.name || !user.email)) {
          try {
            const prof = await mobileApi.getProfile();
            if (prof?.success && prof?.user) {
              user = prof.user;
            }
          } catch (_) {}
        }

        if (!active) return;
        if (session?.token && user) {
          setAuthUser(user);
          setGuestName((prev) => (prev.trim() ? prev : user.name || ''));
          setGuestEmail((prev) => (prev.trim() ? prev : user.email || ''));
          setGuestPhone((prev) => (prev.trim() ? prev : user.phone || ''));
        }
      } catch (_) {}
    };

    syncAuthenticatedUser();
    const unsub = navigation?.addListener?.('focus', syncAuthenticatedUser);
    return () => {
      active = false;
      if (typeof unsub === 'function') unsub();
    };
  }, [navigation]);

  // Price Calculations (supporting active hotel room percentage discounts, matching backend discountEngine)
  const originalRoomRate = Number(room?.original_price || room?.price || room?.price_per_night || 0);
  const discountPct = Number(room?.discount_percentage || 0);
  const originalBaseAmount = Math.round(originalRoomRate * nights * roomsCount);
  const discountAmount = discountPct > 0 ? Math.round((originalBaseAmount * discountPct) / 100) : 0;
  const baseAmount = Math.max(0, originalBaseAmount - discountAmount);
  const taxesAndFees = Math.round(baseAmount * 0.12);
  const totalAmount = baseAmount + taxesAndFees;

  // Validation
  const isFormValid = Boolean(
    guestName.trim().length > 1 &&
    guestEmail.trim().length > 3 &&
    guestPhone.trim().length > 5
  );

  const handleProceedToPayment = async () => {
    await mobileApi.restoreSession();

    if (!guestName.trim()) {
      setErrorMessage('Please enter the primary guest full name.');
      return;
    }
    if (!guestEmail.trim() || !guestEmail.includes('@')) {
      setErrorMessage('Please enter a valid guest email address.');
      return;
    }
    if (!guestPhone.trim()) {
      setErrorMessage('Please enter a valid contact phone number.');
      return;
    }

    setErrorMessage(null);

    const pickupPayload = pickupRequired
      ? {
          required: true,
          location_name: pickupLocation.trim() || 'Station to Hotel',
          pickup_date: isoCheckIn,
          pickup_time: pickupTime.trim() || '10:30 AM',
        }
      : { required: false };

    const paymentState = {
      hotel,
      room,
      bookingData: {
        hotel_id: hotel?.id,
        room_id: room?.id,
        check_in_date: isoCheckIn,
        check_out_date: isoCheckOut,
        formattedCheckIn: rawCheckIn,
        formattedCheckOut: rawCheckOut,
        nights,
        guests_count: guestsCount,
        rooms_count: roomsCount,
        customer_name: guestName.trim(),
        customer_email: guestEmail.trim(),
        customer_phone: guestPhone.trim(),
        original_base_amount: originalBaseAmount,
        discount_percentage: discountPct,
        discount_amount: discountAmount,
        base_amount: baseAmount,
        tax_amount: taxesAndFees,
        total_amount: totalAmount,
        pickup: pickupPayload,
      },
    };

    if (!mobileApi.token) {
      navigation.navigate('Login', {
        returnTo: 'Payment',
        bookingState: paymentState,
      });
    } else {
      navigation.navigate('Payment', paymentState);
    }
  };

  const hotelCoverImage =
    hotel?.coverImage ||
    hotel?.cover_image ||
    (hotel?.images && hotel?.images[0]) ||
    null;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8' }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={isDark ? '#1E293B' : '#FFFFFF'}
      />

      <View style={styles.responsiveWrapper}>
        {/* 1. Header Bar */}
        <View style={[styles.topHeader, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#FFE8D6' }]}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            activeOpacity={0.7}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="arrow-back" size={22} color={isDark ? '#F8FAFC' : '#1A1A2E'} />
          </TouchableOpacity>

          <View style={styles.headerTitleContainer}>
            <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
              Review Reservation
            </Text>
            <Text style={[styles.headerSubtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
              Bengal Stay · Step 2 of 3
            </Text>
          </View>

          <View style={styles.headerRightPlaceholder} />
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.container}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* 2. Hotel & Room Summary Card */}
            <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
              <View style={styles.hotelCardRow}>
                {hotelCoverImage ? (
                  <Image source={{ uri: hotelCoverImage }} style={styles.hotelCoverImage} resizeMode="cover" />
                ) : (
                  <View style={[styles.hotelPlaceholderImage, { backgroundColor: isDark ? '#334155' : '#FFF3EB' }]}>
                    <Ionicons name="business" size={30} color="#007A8C" />
                  </View>
                )}

                <View style={styles.hotelInfoCol}>
                  <Text style={[styles.hotelNameText, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]} numberOfLines={2}>
                    {hotel?.name || 'Selected Property'}
                  </Text>

                  <View style={styles.hotelLocationRow}>
                    <Ionicons name="location-sharp" size={13} color="#007A8C" style={{ marginRight: 3 }} />
                    <Text style={[styles.hotelLocationText, { color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
                      {hotel?.city ? `${hotel.city}${hotel.state ? `, ${hotel.state}` : ''}` : 'West Bengal'}
                    </Text>
                  </View>

                  <View style={styles.roomBadge}>
                    <Ionicons name="bed-outline" size={12} color="#007A8C" style={{ marginRight: 4 }} />
                    <Text style={styles.roomBadgeText} numberOfLines={1}>
                      {room?.name || room?.room_name || 'Standard Room'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* 3. Reservation Schedule Card */}
            <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
              <View style={styles.cardHeaderRow}>
                <Ionicons name="calendar-outline" size={18} color="#007A8C" style={{ marginRight: 8 }} />
                <Text style={[styles.cardSectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Reservation Schedule
                </Text>
              </View>

              <View style={styles.scheduleGrid}>
                {/* Check-In */}
                <View style={styles.scheduleCol}>
                  <Text style={[styles.scheduleLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>CHECK-IN</Text>
                  <Text style={[styles.scheduleDate, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                    {displayCheckIn}
                  </Text>
                  <View style={styles.timeTag}>
                    <Ionicons name="time-outline" size={11} color="#007A8C" style={{ marginRight: 3 }} />
                    <Text style={styles.timeTagText}>From 2:00 PM</Text>
                  </View>
                </View>

                {/* Divider Arrow */}
                <View style={styles.scheduleArrowCol}>
                  <Ionicons name="arrow-forward" size={16} color="#94A3B8" />
                </View>

                {/* Check-Out */}
                <View style={styles.scheduleCol}>
                  <Text style={[styles.scheduleLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>CHECK-OUT</Text>
                  <Text style={[styles.scheduleDate, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                    {displayCheckOut}
                  </Text>
                  <View style={styles.timeTag}>
                    <Ionicons name="time-outline" size={11} color="#007A8C" style={{ marginRight: 3 }} />
                    <Text style={styles.timeTagText}>Until 11:00 AM</Text>
                  </View>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: isDark ? '#334155' : '#FFE8D6' }]} />

              <View style={styles.scheduleDetailRow}>
                <View style={styles.scheduleDetailItem}>
                  <Ionicons name="moon-outline" size={15} color="#007A8C" style={{ marginRight: 6 }} />
                  <Text style={[styles.scheduleDetailLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Total Duration</Text>
                </View>
                <Text style={[styles.scheduleDetailValue, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  {nights} Night{nights > 1 ? 's' : ''}
                </Text>
              </View>

              <View style={styles.scheduleDetailRow}>
                <View style={styles.scheduleDetailItem}>
                  <Ionicons name="people-outline" size={15} color="#FF6A00" style={{ marginRight: 6 }} />
                  <Text style={[styles.scheduleDetailLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Guests & Rooms</Text>
                </View>
                <Text style={[styles.scheduleDetailValue, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  {guestsCount} Guest{guestsCount > 1 ? 's' : ''}, {roomsCount} Room{roomsCount > 1 ? 's' : ''}
                </Text>
              </View>
            </View>

            {/* 3B. Optional Complimentary Hotel Pickup Card */}
            <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
              <View style={styles.pickupHeaderRow}>
                <View style={styles.pickupTitleGroup}>
                  <Ionicons name="car-outline" size={18} color="#FF6A00" style={{ marginRight: 8 }} />
                  <Text style={[styles.cardSectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                    Complimentary Hotel Pickup
                  </Text>
                </View>
                <View style={styles.freeBadge}>
                  <Text style={styles.freeBadgeText}>FREE</Text>
                </View>
              </View>

              <Text style={[styles.pickupSubtitle, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                Optional station, bus stand, or airport transfer at ₹0 extra charge.
              </Text>

              <View style={styles.pickupPillRow}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={[
                    styles.pickupOptionPill,
                    !pickupRequired
                      ? styles.pickupOptionPillActive
                      : { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#FFD6BA' },
                  ]}
                  onPress={() => setPickupRequired(false)}
                >
                  <Text
                    style={[
                      styles.pickupOptionText,
                      !pickupRequired ? styles.pickupOptionTextActive : { color: isDark ? '#CBD5E1' : '#6B7280' },
                    ]}
                  >
                    No, thanks
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.85}
                  style={[
                    styles.pickupOptionPill,
                    pickupRequired
                      ? styles.pickupOptionPillActive
                      : { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#FFD6BA' },
                  ]}
                  onPress={() => setPickupRequired(true)}
                >
                  <Ionicons
                    name={pickupRequired ? 'checkmark-circle' : 'car-sport-outline'}
                    size={15}
                    color={pickupRequired ? '#FFFFFF' : '#FF6A00'}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.pickupOptionText,
                      pickupRequired ? styles.pickupOptionTextActive : { color: '#FF6A00' },
                    ]}
                  >
                    Yes, Add Free Pickup
                  </Text>
                </TouchableOpacity>
              </View>

              {pickupRequired && (
                <View style={styles.pickupDetailsBox}>
                  <View style={styles.formGroup}>
                    <Text style={[styles.inputLabel, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                      PICKUP POINT / STATION / AIRPORT
                    </Text>
                    <View style={[styles.inputContainer, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#FFD6BA' }]}>
                      <Ionicons name="location-outline" size={17} color="#FF6A00" style={styles.inputIcon} />
                      <TextInput
                        style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                        value={pickupLocation}
                        onChangeText={setPickupLocation}
                        placeholder="e.g. Digha Railway Station / Bus Stand"
                        placeholderTextColor="#94A3B8"
                      />
                    </View>
                  </View>

                  <View style={[styles.formGroup, { marginBottom: 0 }]}>
                    <Text style={[styles.inputLabel, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                      PREFERRED ARRIVAL / PICKUP TIME (OPTIONAL)
                    </Text>
                    <View style={[styles.inputContainer, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#FFD6BA' }]}>
                      <Ionicons name="time-outline" size={17} color="#FF6A00" style={styles.inputIcon} />
                      <TextInput
                        style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                        value={pickupTime}
                        onChangeText={setPickupTime}
                        placeholder="e.g. 10:30 AM"
                        placeholderTextColor="#94A3B8"
                      />
                    </View>
                  </View>
                </View>
              )}
            </View>

            {/* 4. Primary Guest Information Card */}
            <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
              <View style={styles.cardHeaderRow}>
                <Ionicons name="person-outline" size={18} color="#007A8C" style={{ marginRight: 8 }} />
                <Text style={[styles.cardSectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Primary Guest Information
                </Text>
              </View>

              {errorMessage ? (
                <View style={styles.errorNotice}>
                  <Ionicons name="alert-circle-outline" size={16} color="#DC2626" style={{ marginRight: 6 }} />
                  <Text style={styles.errorNoticeText}>{errorMessage}</Text>
                </View>
              ) : null}

              {/* Full Name */}
              <View style={styles.formGroup}>
                <Text style={[styles.inputLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  FULL NAME <Text style={{ color: '#FF6A00' }}>*</Text>
                </Text>
                <View style={[styles.inputContainer, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#E2E8F0' }]}>
                  <Ionicons name="person-outline" size={17} color="#64748B" style={styles.inputIcon} />
                  <TextInput
                    style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                    value={guestName}
                    onChangeText={text => {
                      setGuestName(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Enter full name"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="words"
                  />
                </View>
              </View>

              {/* Email Address */}
              <View style={styles.formGroup}>
                <Text style={[styles.inputLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  EMAIL ADDRESS <Text style={{ color: '#FF6A00' }}>*</Text>
                </Text>
                <View style={[styles.inputContainer, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#E2E8F0' }]}>
                  <Ionicons name="mail-outline" size={17} color="#64748B" style={styles.inputIcon} />
                  <TextInput
                    style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                    value={guestEmail}
                    onChangeText={text => {
                      setGuestEmail(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Enter email address"
                    placeholderTextColor="#94A3B8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>
              </View>

              {/* Contact Phone */}
              <View style={[styles.formGroup, { marginBottom: 4 }]}>
                <Text style={[styles.inputLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  CONTACT PHONE <Text style={{ color: '#FF6A00' }}>*</Text>
                </Text>
                <View style={[styles.inputContainer, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', borderColor: isDark ? '#334155' : '#E2E8F0' }]}>
                  <Ionicons name="call-outline" size={17} color="#64748B" style={styles.inputIcon} />
                  <TextInput
                    style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                    value={guestPhone}
                    onChangeText={text => {
                      setGuestPhone(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Enter 10-digit mobile number"
                    placeholderTextColor="#94A3B8"
                    keyboardType="phone-pad"
                  />
                </View>
              </View>
            </View>

            {/* 5. Price Breakdown Card */}
            <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
              <View style={styles.cardHeaderRow}>
                <Ionicons name="receipt-outline" size={18} color="#007A8C" style={{ marginRight: 8 }} />
                <Text style={[styles.cardSectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Price Summary
                </Text>
              </View>

              <View style={styles.priceRow}>
                <Text style={[styles.priceRowLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  {discountAmount > 0 ? 'Original Subtotal (' : ''}
                  ₹{originalRoomRate.toLocaleString('en-IN')} × {nights} night{nights > 1 ? 's' : ''}{roomsCount > 1 ? ` × ${roomsCount} rooms` : ''}
                  {discountAmount > 0 ? ')' : ''}
                </Text>
                <Text
                  style={[
                    styles.priceRowValue,
                    { color: discountAmount > 0 ? '#94A3B8' : (isDark ? '#F8FAFC' : '#1A1A2E') },
                    discountAmount > 0 && { textDecorationLine: 'line-through' },
                  ]}
                >
                  ₹{originalBaseAmount.toLocaleString('en-IN')}
                </Text>
              </View>

              {discountAmount > 0 ? (
                <>
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceRowLabel, { color: '#16A34A', fontWeight: '700' }]}>
                      Offer Discount ({discountPct}% OFF)
                    </Text>
                    <Text style={[styles.priceRowValue, { color: '#16A34A', fontWeight: '700' }]}>
                      -₹{discountAmount.toLocaleString('en-IN')}
                    </Text>
                  </View>

                  <View style={styles.priceRow}>
                    <Text style={[styles.priceRowLabel, { color: isDark ? '#E2E8F0' : '#1A1A2E', fontWeight: '700' }]}>
                      Discounted Subtotal
                    </Text>
                    <Text style={[styles.priceRowValue, { color: isDark ? '#F8FAFC' : '#1A1A2E', fontWeight: '700' }]}>
                      ₹{baseAmount.toLocaleString('en-IN')}
                    </Text>
                  </View>
                </>
              ) : null}

              <View style={styles.priceRow}>
                <View style={styles.taxInfoRow}>
                  <Text style={[styles.priceRowLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                    Taxes & GST (12%)
                  </Text>
                </View>
                <Text style={[styles.priceRowValue, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  ₹{taxesAndFees.toLocaleString('en-IN')}
                </Text>
              </View>

              {pickupRequired && (
                <View style={styles.priceRow}>
                  <Text style={[styles.priceRowLabel, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                    Complimentary Pickup
                  </Text>
                  <Text style={styles.freePriceValue}>FREE (₹0)</Text>
                </View>
              )}

              <View style={[styles.divider, { backgroundColor: isDark ? '#334155' : '#FFE8D6' }]} />

              <View style={styles.totalPriceRow}>
                <View>
                  <Text style={[styles.totalPriceLabel, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                    Total Payable
                  </Text>
                  <Text style={[styles.totalSubtext, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                    All taxes & fees included
                  </Text>
                </View>
                <Text style={styles.totalPriceValue}>
                  ₹{totalAmount.toLocaleString('en-IN')}
                </Text>
              </View>
            </View>

            {/* Assurance Note */}
            <View style={styles.assuranceBox}>
              <Ionicons name="shield-checkmark-outline" size={16} color="#007A8C" style={{ marginRight: 6 }} />
              <Text style={[styles.assuranceText, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                Guaranteed reservation · Instant confirmation on payment
              </Text>
            </View>
          </ScrollView>

          {/* 6. Fixed Bottom Payment Action Area */}
          <View style={[styles.bottomActionBar, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderTopColor: isDark ? '#334155' : '#FFE8D6' }]}>
            <View style={styles.bottomPriceCol}>
              <Text style={[styles.bottomPriceLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                FINAL PAYABLE
              </Text>
              <Text style={styles.bottomPriceValue}>
                ₹{totalAmount.toLocaleString('en-IN')}
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.proceedButton,
                !isFormValid && styles.proceedButtonDisabled,
              ]}
              activeOpacity={0.88}
              onPress={handleProceedToPayment}
            >
              <Text style={styles.proceedButtonText}>Proceed to Payment</Text>
              <Ionicons name="arrow-forward" size={17} color="#FFFFFF" style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  responsiveWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  /* Top Header */
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitleContainer: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  headerRightPlaceholder: {
    width: 38,
  },
  /* Container & Content */
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
  },
  /* Cards */
  card: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#1A1A2E',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(12, 35, 64, 0.04)',
      },
    }),
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  cardSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  /* Hotel Summary Card */
  hotelCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hotelCoverImage: {
    width: 76,
    height: 76,
    borderRadius: 14,
    backgroundColor: '#E2E8F0',
  },
  hotelPlaceholderImage: {
    width: 76,
    height: 76,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hotelInfoCol: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  hotelNameText: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  hotelLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  hotelLocationText: {
    fontSize: 12,
    fontWeight: '500',
  },
  roomBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#FFF3EB',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 6,
  },
  roomBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FF6A00',
  },
  /* Schedule Card */
  scheduleGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  scheduleCol: {
    flex: 1,
  },
  scheduleArrowCol: {
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  scheduleLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  scheduleDate: {
    fontSize: 13,
    fontWeight: '700',
  },
  timeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  timeTagText: {
    fontSize: 11,
    color: '#FF6A00',
    fontWeight: '500',
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
  scheduleDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 4,
  },
  scheduleDetailItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scheduleDetailLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  scheduleDetailValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  /* Form Inputs */
  formGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 5,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
  },
  inputIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    height: '100%',
  },
  errorNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#F87171',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  errorNoticeText: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '500',
    flex: 1,
  },
  /* Price Summary */
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 4,
  },
  taxInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  priceRowLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  priceRowValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  totalPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 2,
  },
  totalPriceLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  totalSubtext: {
    fontSize: 11,
    marginTop: 1,
  },
  totalPriceValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FF6A00',
  },
  /* Assurance */
  assuranceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    marginBottom: 12,
  },
  assuranceText: {
    fontSize: 11,
    fontWeight: '500',
  },
  /* Bottom Action Bar */
  bottomActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#1A1A2E',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.06,
        shadowRadius: 6,
      },
      android: {
        elevation: 6,
      },
      web: {
        boxShadow: '0 -2px 10px rgba(12, 35, 64, 0.05)',
      },
    }),
  },
  bottomPriceCol: {
    justifyContent: 'center',
  },
  bottomPriceLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  bottomPriceValue: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FF6A00',
    marginTop: 1,
  },
  proceedButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FF6A00',
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 12,
    minWidth: 180,
  },
  proceedButtonDisabled: {
    backgroundColor: '#94A3B8',
    opacity: 0.8,
  },
  proceedButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  /* Complimentary Pickup */
  pickupHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  pickupTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  freeBadge: {
    backgroundColor: '#FFF3EB',
    borderWidth: 1,
    borderColor: '#FFD6BA',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  freeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FF6A00',
    letterSpacing: 0.4,
  },
  pickupSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  pickupPillRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pickupOptionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  pickupOptionPillActive: {
    backgroundColor: '#FF6A00',
    borderColor: '#FF6A00',
  },
  pickupOptionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  pickupOptionTextActive: {
    color: '#FFFFFF',
  },
  pickupDetailsBox: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#FFE8D6',
  },
  freePriceValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#16A34A',
  },
});
