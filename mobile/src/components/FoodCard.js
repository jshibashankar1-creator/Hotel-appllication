import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';

export default function FoodCard({
  item,
  onPress,
  onAddToCart,
  onUpdateQuantity,
  cartQuantity = 0,
  fullWidth = false,
  showDescription = false,
  hideHotelName = false,
}) {
  const { isDark } = useTheme();
  const imageUrl = item.image || item.image_url;
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  const rating = item.rating != null ? Number(item.rating).toFixed(1) : null;
  const reviewsCount = item.reviewsCount ?? item.reviews_count ?? item.reviewCount ?? null;
  const price = item.price ?? 0;
  const hotelName = !hideHotelName ? (item.hotel?.name || item.hotelName || null) : null;
  const hasVegFlag = typeof item.isVegetarian === 'boolean';
  const isAvailable = item.isAvailable !== false;

  return (
    <TouchableOpacity
      style={[
        styles.card,
        fullWidth && styles.cardFullWidth,
        {
          backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
          borderColor: isDark ? '#334155' : '#FFE8D6',
        },
      ]}
      onPress={() => onPress && onPress(item)}
      activeOpacity={0.9}
    >
      <View style={[styles.imageContainer, fullWidth && styles.imageContainerFullWidth]}>
        {imageUrl && !imgError ? (
          <Image
            source={{ uri: imageUrl }}
            style={styles.image}
            onError={() => setImgError(true)}
          />
        ) : (
          <View style={[styles.image, styles.placeholder, { backgroundColor: isDark ? '#0F172A' : '#FFF7ED' }]}>
            <Ionicons name="restaurant-outline" size={32} color="#FF6A00" />
          </View>
        )}

        {rating ? (
          <View style={styles.ratingBadge}>
            <Ionicons name="star" size={11} color="#F59E0B" />
            <Text style={styles.ratingText}>
              {' '}{rating}{reviewsCount ? ` (${reviewsCount})` : ''}
            </Text>
          </View>
        ) : null}

        {!isAvailable ? (
          <View style={styles.soldOutOverlay}>
            <Text style={styles.soldOutOverlayText}>Sold Out</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text
            style={[styles.title, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          {hasVegFlag ? (
            <View style={[styles.vegBadge, { borderColor: item.isVegetarian ? '#22C55E' : '#EF4444' }]}>
              <View style={[styles.vegDot, { backgroundColor: item.isVegetarian ? '#22C55E' : '#EF4444' }]} />
            </View>
          ) : null}
        </View>

        {hotelName ? (
          <View style={styles.hotelRow}>
            <Ionicons name="business-outline" size={12} color="#FF6A00" style={{ marginRight: 4 }} />
            <Text style={styles.hotelName} numberOfLines={1}>
              {hotelName}
            </Text>
          </View>
        ) : null}

        <Text style={styles.category} numberOfLines={1}>
          {item.cuisine ? `${item.category || 'Food'} · ${item.cuisine}` : (item.category || 'Freshly Prepared')}
        </Text>

        {showDescription && item.description ? (
          <Text style={[styles.description, { color: isDark ? '#94A3B8' : '#475569' }]} numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}

        <View style={styles.footerRow}>
          <View style={styles.priceBlock}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
              {Number(item.discountPercentage) > 0 && Number(item.originalPrice) > Number(item.discountedPrice ?? price) ? (
                <Text style={styles.originalPriceStrike}>₹{item.originalPrice}</Text>
              ) : null}
              <Text style={styles.price}>₹{item.discountedPrice ?? price}</Text>
            </View>
            {Number(item.discountPercentage) > 0 && Number(item.discountAmount) > 0 ? (
              <Text style={styles.discountSavings}>
                {item.discountPercentage}% OFF · Save ₹{item.discountAmount}
              </Text>
            ) : (
              <Text style={[styles.availabilityLabel, { color: isAvailable ? '#16A34A' : '#DC2626' }]}>
                {isAvailable ? 'Available' : 'Sold Out'}
              </Text>
            )}
          </View>

          {onAddToCart ? (
            !isAvailable ? (
              <View style={styles.soldOutButton}>
                <Text style={styles.soldOutButtonText}>Sold Out</Text>
              </View>
            ) : cartQuantity > 0 ? (
              <View style={styles.stepper}>
                <TouchableOpacity
                  style={styles.stepperBtn}
                  onPress={() => onUpdateQuantity && onUpdateQuantity(item, -1)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons name="remove" size={14} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.stepperQty}>{cartQuantity}</Text>
                <TouchableOpacity
                  style={styles.stepperBtn}
                  onPress={() => onAddToCart(item)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons name="add" size={14} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.addButton}
                onPress={() => onAddToCart(item)}
                activeOpacity={0.85}
              >
                <Ionicons name="add" size={15} color="#FFFFFF" style={{ marginRight: 2 }} />
                <Text style={styles.addButtonText}>Add</Text>
              </TouchableOpacity>
            )
          ) : (
            <Text style={styles.orderHint}>View Details ›</Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 230,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    marginRight: 16,
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#FFE8D6',
    overflow: 'hidden',
  },
  cardFullWidth: {
    width: '100%',
    marginRight: 0,
    marginBottom: 14,
  },
  imageContainer: {
    width: '100%',
    height: 135,
    position: 'relative',
    backgroundColor: '#F1F5F9',
  },
  imageContainerFullWidth: {
    height: 165,
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  placeholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  ratingBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1A1A2E',
  },
  content: {
    padding: 12,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1A1A2E',
    flex: 1,
    letterSpacing: -0.2,
  },
  vegBadge: {
    width: 14,
    height: 14,
    borderWidth: 1.2,
    borderRadius: 3,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6,
  },
  vegDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  hotelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  hotelName: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FF6A00',
    flex: 1,
  },
  category: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
    marginBottom: 10,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  price: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FF6A00',
  },
  orderHint: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FF6A00',
  },
  addButton: {
    backgroundColor: '#FF6A00',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  stepper: {
    backgroundColor: '#FF6A00',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 8,
  },
  stepperBtn: {
    padding: 2,
  },
  stepperQty: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    minWidth: 16,
    textAlign: 'center',
  },
  originalPriceStrike: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
  discountSavings: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#16A34A',
    marginTop: 1,
  },
  description: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 8,
  },
  priceBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  availabilityLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  soldOutOverlay: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    backgroundColor: 'rgba(220, 38, 38, 0.92)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  soldOutOverlayText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  soldOutButton: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  soldOutButtonText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
});
