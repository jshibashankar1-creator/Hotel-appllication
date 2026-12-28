import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Platform,
  Image,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';

// -----------------------------------------------------------------------------
// Offline Local QR Code Generator (Model 2, Version 1-4, Medium Error Correction)
// -----------------------------------------------------------------------------
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGF() {
  let val = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = val;
    GF_EXP[i + 255] = val;
    GF_LOG[val] = i;
    val = (val << 1) ^ (val >= 128 ? 0x11d : 0);
  }
})();

function gfMul(x, y) {
  if (x === 0 || y === 0) return 0;
  return GF_EXP[GF_LOG[x] + GF_LOG[y]];
}

function rsGenPoly(n) {
  let poly = [1];
  for (let i = 0; i < n; i++) {
    const next = [1];
    for (let j = 0; j < poly.length; j++) {
      next[j] = gfMul(poly[j], GF_EXP[i]);
    }
    next.push(0);
    for (let j = 0; j < poly.length; j++) {
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly;
}

function rsCompute(data, numEc) {
  const poly = rsGenPoly(numEc);
  const result = new Uint8Array(numEc);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ result[0];
    for (let j = 0; j < numEc - 1; j++) {
      result[j] = result[j + 1] ^ gfMul(poly[j + 1], factor);
    }
    result[numEc - 1] = gfMul(poly[numEc], factor);
  }
  return result;
}

function generateQRCodeMatrix(text) {
  if (!text || typeof text !== 'string') return null;
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 128) bytes.push(code);
    else if (code < 2048) {
      bytes.push(192 | (code >> 6), 128 | (code & 63));
    } else {
      bytes.push(224 | (code >> 12), 128 | ((code >> 6) & 63), 128 | (code & 63));
    }
  }

  let version = 1;
  let totalDataCodewords = 16;
  let ecCodewords = 10;
  if (bytes.length > 14) {
    version = 2;
    totalDataCodewords = 28;
    ecCodewords = 16;
  }
  if (bytes.length > 26) {
    version = 3;
    totalDataCodewords = 44;
    ecCodewords = 26;
  }
  if (bytes.length > 42) {
    version = 4;
    totalDataCodewords = 64;
    ecCodewords = 36;
  }

  const bits = [];
  function pushBits(val, len) {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  }

  pushBits(4, 4); // Byte mode (0100)
  pushBits(bytes.length, 8); // Length
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalDataCodewords * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  const dataCodewords = new Uint8Array(totalDataCodewords);
  for (let i = 0; i < totalDataCodewords; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    dataCodewords[i] = b;
  }

  const ec = rsCompute(dataCodewords, ecCodewords);
  const allCodewords = new Uint8Array(totalDataCodewords + ecCodewords);
  allCodewords.set(dataCodewords, 0);
  allCodewords.set(ec, totalDataCodewords);

  const size = 17 + version * 4;
  const matrix = Array.from({ length: size }, () => Array(size).fill(null));

  function setFinder(r, c) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
          if (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)) {
            matrix[nr][nc] = true;
          } else {
            matrix[nr][nc] = false;
          }
        } else {
          matrix[nr][nc] = false;
        }
      }
    }
  }

  setFinder(0, 0);
  setFinder(0, size - 7);
  setFinder(size - 7, 0);

  if (version >= 2) {
    const alignPos = [18, 22, 26][version - 2];
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const isBorder = Math.abs(dr) === 2 || Math.abs(dc) === 2;
        const isCenter = dr === 0 && dc === 0;
        matrix[alignPos + dr][alignPos + dc] = isBorder || isCenter;
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    if (matrix[6][i] === null) matrix[6][i] = i % 2 === 0;
    if (matrix[i][6] === null) matrix[i][6] = i % 2 === 0;
  }

  matrix[size - 8][8] = true;

  const formatBits = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
  for (let i = 0; i < 6; i++) matrix[8][i] = Boolean(formatBits[i]);
  matrix[8][7] = Boolean(formatBits[6]);
  matrix[8][8] = Boolean(formatBits[7]);
  matrix[7][8] = Boolean(formatBits[8]);
  for (let i = 9; i < 15; i++) matrix[14 - i][8] = Boolean(formatBits[i]);
  for (let i = 0; i < 7; i++) matrix[size - 1 - i][8] = Boolean(formatBits[i]);
  for (let i = 7; i < 15; i++) matrix[8][size - 15 + i] = Boolean(formatBits[i]);

  const totalCodewordBits = [];
  for (const cw of allCodewords) {
    for (let b = 7; b >= 0; b--) totalCodewordBits.push((cw >> b) & 1);
  }

  let bitIdx = 0;
  let up = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let v = 0; v < size; v++) {
      const row = up ? size - 1 - v : v;
      for (let c = 0; c < 2; c++) {
        const col = right - c;
        if (matrix[row][col] === null) {
          const bit = bitIdx < totalCodewordBits.length ? totalCodewordBits[bitIdx++] : 0;
          const mask = (row + col) % 2 === 0;
          matrix[row][col] = Boolean(bit ^ (mask ? 1 : 0));
        }
      }
    }
    up = !up;
  }

  return matrix;
}

function QRCodeSvg({ value, size = 88, color = '#1A1A2E', backgroundColor = '#FFFFFF' }) {
  const matrix = useMemo(() => generateQRCodeMatrix(value), [value]);
  if (!matrix) return null;

  const n = matrix.length;
  let path = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        path += `M${c},${r}h1v1h-1z `;
      }
    }
  }

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} style={{ backgroundColor }}>
      <Path d={path} fill={color} />
    </Svg>
  );
}

// -----------------------------------------------------------------------------
// Amenity Icon Mapper
// -----------------------------------------------------------------------------
const AMENITY_ICON_MAP = {
  'Free WiFi': 'wifi-outline',
  'WiFi': 'wifi-outline',
  'Internet': 'wifi-outline',
  'Swimming Pool': 'water-outline',
  'Pool': 'water-outline',
  'Beach Access': 'umbrella-outline',
  'Beachfront': 'umbrella-outline',
  'Sea View': 'eye-outline',
  'Restaurant': 'restaurant-outline',
  'Dining': 'restaurant-outline',
  'Room Service': 'fast-food-outline',
  'Spa': 'sparkles-outline',
  'Wellness': 'sparkles-outline',
  'Spa & Wellness': 'sparkles-outline',
  'Fitness Center': 'barbell-outline',
  'Gym': 'barbell-outline',
  'Air Conditioning': 'snow-outline',
  'AC': 'snow-outline',
  'Parking': 'car-outline',
  'Free Parking': 'car-outline',
  'Valet Parking': 'car-outline',
  '24/7 Front Desk': 'time-outline',
  'Concierge': 'person-outline',
  'Bar / Lounge': 'wine-outline',
  'Bar': 'wine-outline',
};

function getValidImageUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (trimmed.includes('localhost') || trimmed.includes('127.0.0.1')) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:image')) {
    return trimmed;
  }
  return null;
}

function formatBookingDate(dateStr) {
  if (!dateStr) return 'N/A';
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
    return String(dateStr);
  }
}

export default function BookingConfirmationScreen({ route, navigation }) {
  const { isDark } = useTheme();

  const hotel = route.params?.hotel || {};
  const room = route.params?.room || {};
  const booking = route.params?.booking || {};

  const [imageError, setImageError] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  // Extract booking details cleanly
  const bookingId = booking?.id || booking?.booking_id || null;
  const bookingCode = booking?.booking_code || booking?.booking_id || booking?.id || null;
  const hotelName = hotel?.name || booking?.hotel_name || 'Selected Property';
  const hotelLocation = hotel?.city ? `${hotel.city}${hotel.state ? `, ${hotel.state}` : ''}` : (booking?.location || 'West Bengal');
  const roomName = room?.name || room?.room_name || booking?.room_name || null;

  const checkInDate = booking?.check_in_date || booking?.formattedCheckIn || null;
  const checkOutDate = booking?.check_out_date || booking?.formattedCheckOut || null;
  const displayCheckIn = formatBookingDate(checkInDate);
  const displayCheckOut = formatBookingDate(checkOutDate);

  const guestsCount = booking?.guests_count || booking?.guestsCount || 2;
  const roomsCount = booking?.rooms_count || booking?.roomsCount || 1;
  const totalAmount = booking?.total_amount || booking?.amount || null;

  const guestName = booking?.customer_name || booking?.guest_name || 'Patron';
  const guestEmail = booking?.customer_email || booking?.guest_email || '';
  const guestPhone = booking?.customer_phone || booking?.guest_phone || '';

  // Valid cover image (excludes any localhost URLs)
  const rawImage = hotel?.coverImage || hotel?.cover_image || (hotel?.images && hotel?.images[0]) || booking?.hotel_image || null;
  const validImageUrl = !imageError ? getValidImageUrl(rawImage) : null;

  // Real amenities from hotel
  const rawAmenities = Array.isArray(hotel?.amenities) ? hotel.amenities : [];
  const displayAmenities = rawAmenities.slice(0, 4);

  const handleDownloadTicket = () => {
    if (Platform.OS === 'web') {
      try {
        const ticketContent = `================================================
BENGAL STAY · LUXURY RESERVATION E-TICKET
================================================
Booking Reference : ${bookingCode || 'CONFIRMED'}
Property          : ${hotelName}
Location          : ${hotelLocation}
${roomName ? `Room Category     : ${roomName}\n` : ''}Check-In Date     : ${displayCheckIn} (From 2:00 PM)
Check-Out Date    : ${displayCheckOut} (Until 11:00 AM)
Guests & Rooms    : ${guestsCount} Guests · ${roomsCount} Room(s)
Primary Guest     : ${guestName}
${guestPhone ? `Contact Phone     : ${guestPhone}\n` : ''}${guestEmail ? `Email Address     : ${guestEmail}\n` : ''}Status            : CONFIRMED
${totalAmount ? `Total Paid        : ₹${Number(totalAmount).toLocaleString('en-IN')}\n` : ''}================================================
Issued by HotelHub & Bengal Stay VIP Concierge
Scan QR code at front desk for priority check-in.
================================================`;

        const blob = new Blob([ticketContent], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `E-Ticket-${bookingCode || 'Booking'}.txt`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        setDownloadSuccess(true);
        setTimeout(() => setDownloadSuccess(false), 4000);
      } catch (err) {
        Alert.alert('Download Error', 'Could not save e-ticket. Redirecting to digital itinerary.');
        navigation.navigate('BookingDetails', { booking, hotel });
      }
    } else {
      navigation.navigate('BookingDetails', { booking, hotel });
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8' }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={isDark ? '#1E293B' : '#FFFFFF'}
      />

      <View style={styles.responsiveWrapper}>
        {/* Top Header */}
        <View style={[styles.topHeader, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#FFE8D6' }]}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => navigation.navigate('MainTabs')}
            activeOpacity={0.7}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="home-outline" size={20} color={isDark ? '#F8FAFC' : '#1A1A2E'} />
          </TouchableOpacity>

          <View style={styles.headerTitleContainer}>
            <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
              Booking Confirmation
            </Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <ScrollView
          style={styles.container}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Success Checkmark Section */}
          <View style={styles.successSection}>
            <View style={styles.checkOuterRing}>
              <View style={styles.checkInnerCircle}>
                <Ionicons name="checkmark" size={36} color="#FFFFFF" />
              </View>
            </View>
            <Text style={[styles.confirmedTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
              Booking Confirmed!
            </Text>
            <Text style={[styles.confirmedSubtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
              Your stay is booked. Here are your reservation details.
            </Text>
          </View>

          {/* Digital Booking Pass Card */}
          <View style={[styles.passCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
            {/* Pass Header */}
            <View style={styles.passHeaderRow}>
              <View>
                <Text style={styles.passBrandTag}>DIGITAL BOOKING PASS</Text>
                <Text style={[styles.passPropertyTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]} numberOfLines={1}>
                  {hotelName}
                </Text>
              </View>
              <View style={styles.confirmedBadge}>
                <Ionicons name="shield-checkmark" size={13} color="#10B981" style={{ marginRight: 4 }} />
                <Text style={styles.confirmedBadgeText}>CONFIRMED</Text>
              </View>
            </View>

            {/* Visual Top Row: Local QR Code & Hotel Image */}
            <View style={styles.passVisualRow}>
              {/* Local Offline SVG QR Code */}
              <View style={[styles.qrContainer, { backgroundColor: '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' }]}>
                {bookingCode ? (
                  <>
                    <QRCodeSvg value={bookingCode} size={84} color="#0C2340" />
                    <Text style={styles.qrCodeLabel} numberOfLines={1}>
                      {bookingCode}
                    </Text>
                  </>
                ) : (
                  <View style={styles.qrUnavailableBox}>
                    <Ionicons name="qr-code-outline" size={28} color="#94A3B8" />
                    <Text style={styles.qrUnavailableText}>QR Unavailable</Text>
                  </View>
                )}
              </View>

              {/* Real Hotel Cover Image with Graceful Local Fallback */}
              <View style={[styles.hotelImageContainer, { backgroundColor: isDark ? '#0F172A' : '#F1F5F9' }]}>
                {validImageUrl ? (
                  <Image
                    source={{ uri: validImageUrl }}
                    style={styles.hotelImage}
                    resizeMode="cover"
                    onError={() => setImageError(true)}
                  />
                ) : (
                  <View style={styles.hotelImageFallback}>
                    <Ionicons name="business" size={32} color="#007A8C" />
                    <Text style={[styles.hotelFallbackText, { color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
                      {hotelName}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* Details Grid */}
            <View style={styles.detailsGrid}>
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Booking ID</Text>
                <Text style={[styles.detailValue, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  #{bookingCode || 'CONFIRMED'}
                </Text>
              </View>

              {roomName ? (
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Room Type</Text>
                  <Text style={[styles.detailValue, { color: '#FF6A00' }]}>
                    {roomName}
                  </Text>
                </View>
              ) : null}

              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Check-in</Text>
                <Text style={[styles.detailValue, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  {displayCheckIn} (2:00 PM)
                </Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Check-out</Text>
                <Text style={[styles.detailValue, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  {displayCheckOut} (11:00 AM)
                </Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Guests & Rooms</Text>
                <Text style={[styles.detailValue, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  {guestsCount} Guest{guestsCount > 1 ? 's' : ''} · {roomsCount} Room{roomsCount > 1 ? 's' : ''}
                </Text>
              </View>

              {totalAmount ? (
                <View style={[styles.detailRow, { marginBottom: 0 }]}>
                  <Text style={[styles.detailLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Total Paid</Text>
                  <Text style={[styles.detailValue, { color: '#FF6A00', fontWeight: '800' }]}>
                    ₹{Number(totalAmount).toLocaleString('en-IN')}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Real Hotel Amenities with Professional Icons */}
            {displayAmenities.length > 0 ? (
              <>
                <View style={[styles.divider, { backgroundColor: isDark ? '#334155' : '#FFE8D6' }]} />
                <View style={styles.amenitiesContainer}>
                  <Text style={[styles.amenitiesHeading, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                    INCLUDED AMENITIES
                  </Text>
                  <View style={styles.amenitiesRow}>
                    {displayAmenities.map((amenity, idx) => {
                      const iconName = AMENITY_ICON_MAP[amenity] || 'checkmark-circle-outline';
                      return (
                        <View key={`amenity-${idx}`} style={styles.amenityItem}>
                          <View style={styles.amenityIconCircle}>
                            <Ionicons name={iconName} size={15} color="#007A8C" />
                          </View>
                          <Text style={[styles.amenityText, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]} numberOfLines={1}>
                            {amenity}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </>
            ) : null}
          </View>

          {/* Download Success Notice */}
          {downloadSuccess ? (
            <View style={styles.downloadSuccessBox}>
              <Ionicons name="checkmark-circle" size={16} color="#10B981" style={{ marginRight: 6 }} />
              <Text style={styles.downloadSuccessText}>
                E-Ticket downloaded successfully to your device.
              </Text>
            </View>
          ) : null}

          {/* Action Buttons */}
          <TouchableOpacity
            style={styles.primaryButton}
            activeOpacity={0.88}
            onPress={() => navigation.navigate('MainTabs', { screen: 'Bookings' })}
          >
            <Ionicons name="calendar-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
            <Text style={styles.primaryButtonText}>View My Bookings</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.secondaryButton, { borderColor: isDark ? '#334155' : '#CBD5E1', backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}
            activeOpacity={0.88}
            onPress={handleDownloadTicket}
          >
            <Ionicons name="download-outline" size={18} color="#007A8C" style={{ marginRight: 8 }} />
            <Text style={styles.secondaryButtonText}>Download E-Ticket</Text>
          </TouchableOpacity>
        </ScrollView>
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
    maxWidth: 640,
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
  headerButton: {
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
  /* Content */
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 40,
  },
  /* Success Checkmark Section */
  successSection: {
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 8,
  },
  checkOuterRing: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: '#FFF3EB',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  checkInnerCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#FF6A00',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#FF6A00',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.25,
        shadowRadius: 6,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  confirmedTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 6,
    textAlign: 'center',
  },
  confirmedSubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    fontWeight: '500',
    paddingHorizontal: 16,
  },
  /* Digital Pass Card */
  passCard: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#1A1A2E',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
      web: {
        boxShadow: '0 4px 16px rgba(12, 35, 64, 0.05)',
      },
    }),
  },
  passHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  passBrandTag: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FF6A00',
    letterSpacing: 1,
    marginBottom: 2,
  },
  passPropertyTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  confirmedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  confirmedBadgeText: {
    color: '#059669',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  /* Top Visual Row */
  passVisualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  qrContainer: {
    width: 106,
    height: 106,
    borderRadius: 14,
    borderWidth: 1,
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrCodeLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 2,
    letterSpacing: 0.3,
  },
  qrUnavailableBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrUnavailableText: {
    fontSize: 9,
    color: '#94A3B8',
    marginTop: 4,
    fontWeight: '600',
  },
  hotelImageContainer: {
    flex: 1,
    marginLeft: 14,
    height: 106,
    borderRadius: 14,
    overflow: 'hidden',
  },
  hotelImage: {
    width: '100%',
    height: '100%',
  },
  hotelImageFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  hotelFallbackText: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
  },
  /* Details Grid */
  detailsGrid: {
    marginBottom: 6,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 9,
  },
  detailLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 14,
  },
  /* Amenities */
  amenitiesContainer: {
    marginTop: 2,
  },
  amenitiesHeading: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  amenitiesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  amenityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginRight: 6,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#FFE8D6',
  },
  amenityIconCircle: {
    marginRight: 5,
  },
  amenityText: {
    fontSize: 11,
    fontWeight: '600',
  },
  /* Notice */
  downloadSuccessBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  downloadSuccessText: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '600',
    flex: 1,
  },
  /* Buttons */
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FF6A00',
    borderRadius: 14,
    height: 50,
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#FF6A00',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.25,
        shadowRadius: 6,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    height: 50,
    borderWidth: 1.5,
  },
  secondaryButtonText: {
    color: '#FF6A00',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
