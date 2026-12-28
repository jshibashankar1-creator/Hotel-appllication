import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';


export default function RoomDetailsScreen({ route, navigation }) {
  const { isDark } = useTheme();
  const hotel = route.params?.hotel || {};
  const room = route.params?.room || (hotel?.rooms && hotel?.rooms[0]) || {};

  const roomPrice = room?.price || room?.price_per_night || 0;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0F1115' : '#FFFBF8' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={isDark ? '#0F1115' : '#FFFBF8'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { backgroundColor: isDark ? '#0F1115' : '#FFFBF8' }]}
      >
        <Image
          source={{ uri: room?.image || (room?.photos && room?.photos[0]) || hotel?.coverImage || hotel?.cover_image }}
          style={styles.heroImage}
        />

        <View style={styles.content}>
          <View style={styles.rowBetween}>
            <Text style={styles.hotelName}>{hotel.name}</Text>
            <View style={[styles.roomTypeBadge, { backgroundColor: isDark ? '#222833' : '#FFF3EB' }]}>
              <Text style={styles.roomTypeBadgeText}>{room.type || room.room_type || 'Luxury Suite'}</Text>
            </View>
          </View>

          <Text style={[styles.roomTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
            {room.name || room.room_name || 'Deluxe Room'}
          </Text>
          <Text style={[styles.capacityText, { color: isDark ? '#94A3B8' : '#64748B' }]}>
            👥 Maximum Capacity: {room.max_guests || 2} Guests
          </Text>

          <View style={[styles.cardSection, { backgroundColor: isDark ? '#1D212A' : '#FFFFFF', borderColor: isDark ? '#2A303A' : '#FFE8D6' }]}>
            <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>Room Features & Amenities</Text>
            <View style={styles.featureRow}><Text style={[styles.featureText, { color: isDark ? '#CBD5E1' : '#334155' }]}>🛏️ King Size Signature Mattress</Text></View>
            <View style={styles.featureRow}><Text style={[styles.featureText, { color: isDark ? '#CBD5E1' : '#334155' }]}>🚿 Marble En-Suite Bathroom & Rain Shower</Text></View>
            <View style={styles.featureRow}><Text style={[styles.featureText, { color: isDark ? '#CBD5E1' : '#334155' }]}>📶 Complimentary 1Gbps High-Speed Wi-Fi</Text></View>
            <View style={styles.featureRow}><Text style={[styles.featureText, { color: isDark ? '#CBD5E1' : '#334155' }]}>☕ In-Room Espresso Machine & Artisan Bar</Text></View>
            <View style={styles.featureRow}><Text style={[styles.featureText, { color: isDark ? '#CBD5E1' : '#334155' }]}>❄️ Smart Climate Control & Air Purification</Text></View>
          </View>

          <View style={[styles.cardSection, { backgroundColor: isDark ? '#1D212A' : '#FFFFFF', borderColor: isDark ? '#2A303A' : '#FFE8D6' }]}>
            <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>Room Overview</Text>
            <Text style={[styles.descText, { color: isDark ? '#CBD5E1' : '#475569' }]}>
              {room.description || 'Designed with bespoke Italian furnishings, rich textures, and panoramic skyline views, this expansive room delivers supreme comfort, tranquil soundproofing, and intuitive digital controls.'}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      <View style={[styles.bottomBar, { backgroundColor: isDark ? '#171A21' : '#FFFFFF', borderTopColor: isDark ? '#2A303A' : '#FFE8D6' }]}>
        <View>
          <Text style={[styles.priceLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>Nightly Rate</Text>
          <Text style={[styles.priceValue, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
            ₹{roomPrice.toLocaleString()}
            <Text style={styles.gstText}> + taxes</Text>
          </Text>
        </View>

        <TouchableOpacity
          style={styles.bookBtn}
          activeOpacity={0.88}
          onPress={() => navigation.navigate('BookingReview', { hotel, selectedRoom: room })}
        >
          <Text style={styles.bookBtnText}>Select Room →</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.primaryDark,
  },
  scrollContent: {
    paddingBottom: 20,
    backgroundColor: COLORS.background,
  },
  heroImage: {
    width: '100%',
    height: 250,
    resizeMode: 'cover',
  },
  content: {
    padding: 20,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hotelName: {
    fontSize: 14,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  roomTypeBadge: {
    backgroundColor: COLORS.primarySurface,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  roomTypeBadgeText: {
    color: COLORS.gold,
    fontSize: 10,
    fontWeight: '800',
  },
  roomTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textDark,
    marginTop: 4,
  },
  capacityText: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4,
    marginBottom: 16,
  },
  cardSection: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textDark,
    marginBottom: 10,
  },
  featureRow: {
    paddingVertical: 4,
  },
  featureText: {
    fontSize: 13,
    color: COLORS.textBody,
  },
  descText: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textBody,
  },
  bottomBar: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 20,
    paddingVertical: 14,
    paddingBottom: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  priceLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  priceValue: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.textDark,
  },
  gstText: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  bookBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 14,
  },
  bookBtnText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
  },
});
