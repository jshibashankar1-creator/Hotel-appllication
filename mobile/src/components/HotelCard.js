import React, { useState } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';

export default function HotelCard({ hotel, onPress, onToggleFavorite, isFavorite = false, nights = 2 }) {
  const { isDark } = useTheme();
  const [imageError, setImageError] = useState(false);
  const currency = hotel.currency || '₹';
  const price = hotel.pricePerNight || hotel.starting_price || (hotel.rooms && hotel.rooms[0]?.discounted_price) || (hotel.rooms && hotel.rooms[0]?.price_per_night) || 2400;
  const originalPrice = Number(hotel.original_starting_price || 0);
  const discountPct = Number(hotel.discount_percentage || 0);
  const discountAmount = Number(hotel.discount_amount || 0);
  const hasDiscount = discountPct > 0 && originalPrice > price;
  const totalPrice = price * (nights > 0 ? nights : 2);
  
  const coverUri = hotel.coverImage || hotel.cover_image || (hotel.images && hotel.images[0]) || (hotel.gallery && hotel.gallery[0]);

  const rating = hotel.rating ? Number(hotel.rating).toFixed(1) : '4.8';
  const reviewsCount = hotel.reviews_count || hotel.reviewsCount || '128';
  const locationLabel = hotel.area || hotel.city || 'Riverside area';

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      style={[
        styles.card,
        {
          backgroundColor: isDark ? '#1D212A' : '#FFFFFF',
          borderColor: isDark ? '#2A303A' : '#FFE8D6',
        },
      ]}
      onPress={() => onPress && onPress(hotel)}
    >
      <View style={styles.imageContainer}>
        {coverUri && !imageError ? (
          <Image
            source={{ uri: coverUri }}
            style={styles.image}
            onError={() => setImageError(true)}
          />
        ) : (
          <View style={[styles.image, styles.fallbackImage]}>
            <Ionicons name="business" size={48} color="#94A3B8" />
          </View>
        )}

        {/* Floating Wishlist Heart Button - Matching Screenshot 1 */}
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.favoriteButton}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={isFavorite ? 'Remove from wishlist' : 'Save to wishlist'}
          onPress={(e) => {
            e?.stopPropagation?.();
            onToggleFavorite && onToggleFavorite(hotel.id || hotel._id);
          }}
        >
          <Ionicons
            name={isFavorite ? 'heart' : 'heart-outline'}
            size={18}
            color={isFavorite ? '#FF6A00' : '#1E293B'}
          />
        </TouchableOpacity>
      </View>

      <View style={styles.detailsContainer}>
        {/* Hotel Name */}
        <Text style={[styles.hotelName, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]} numberOfLines={1}>
          {hotel.name || 'Bengal Courtyard'}
        </Text>

        {/* Rating, Location & Price Row */}
        <View style={styles.infoRow}>
          <View style={styles.leftMeta}>
            <View style={styles.ratingAndAreaRow}>
              <Ionicons name="star" size={13} color="#F59E0B" />
              <Text style={[styles.ratingText, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}> {rating}</Text>
              <Text style={styles.reviewsText}> ({reviewsCount})</Text>
              <Text style={styles.dividerDot}> | </Text>
              <Ionicons name="location-sharp" size={12} color="#FF6A00" />
              <Text style={[styles.areaText, { color: isDark ? '#CBD5E1' : '#475569' }]} numberOfLines={1}> {locationLabel}</Text>
            </View>

            {/* Amenities line: Wi-Fi · Breakfast · Parking */}
            <View style={styles.amenitiesRow}>
              <View style={styles.amenityItem}>
                <Ionicons name="wifi" size={12} color="#64748B" />
                <Text style={styles.amenityText}> Wi-Fi</Text>
              </View>
              <Text style={styles.amenityBullet}>·</Text>
              <View style={styles.amenityItem}>
                <Ionicons name="cafe" size={12} color="#64748B" />
                <Text style={styles.amenityText}> Breakfast</Text>
              </View>
              <Text style={styles.amenityBullet}>·</Text>
              <View style={styles.amenityItem}>
                <Ionicons name="car" size={12} color="#64748B" />
                <Text style={styles.amenityText}> Parking</Text>
              </View>
            </View>
          </View>

          {/* Right Price Column */}
          <View style={styles.priceColumn}>
            {hasDiscount ? (
              <Text style={styles.offerSavingsText}>
                {discountPct}% OFF · Save {currency}{Math.round(discountAmount).toLocaleString('en-IN')}/night
              </Text>
            ) : null}
            <View style={styles.priceRow}>
              {hasDiscount ? (
                <Text style={styles.originalPriceStrike}>
                  {currency}{Number(originalPrice).toLocaleString('en-IN')}{' '}
                </Text>
              ) : null}
              <Text style={[styles.priceAmount, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                {currency}{Number(price).toLocaleString('en-IN')}
              </Text>
              <Text style={styles.priceUnit}> / night</Text>
            </View>
            <Text style={styles.totalPriceSubtext}>
              {currency}{Number(totalPrice).toLocaleString('en-IN')} for {nights} nights, before taxes
            </Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    marginBottom: 20,
    overflow: 'hidden',
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#FFE8D6',
  },
  imageContainer: {
    width: '100%',
    height: 195,
    position: 'relative',
    backgroundColor: '#F1F5F9',
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  fallbackImage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  favoriteButton: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  detailsContainer: {
    padding: 16,
  },
  hotelName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1A1A2E',
    marginBottom: 6,
    letterSpacing: -0.2,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  leftMeta: {
    flex: 1,
    paddingRight: 10,
  },
  ratingAndAreaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  ratingText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1A1A2E',
  },
  reviewsText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  dividerDot: {
    color: '#CBD5E1',
    marginHorizontal: 3,
  },
  areaText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
    flexShrink: 1,
  },
  amenitiesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  amenityItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  amenityText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  amenityBullet: {
    marginHorizontal: 5,
    color: '#94A3B8',
    fontSize: 11,
  },
  priceColumn: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceAmount: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FF6A00',
  },
  originalPriceStrike: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
    textDecorationLine: 'line-through',
    marginRight: 4,
  },
  offerSavingsText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#16A34A',
    marginBottom: 2,
  },
  priceUnit: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  totalPriceSubtext: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '400',
    marginTop: 2,
    textAlign: 'right',
  },
});
