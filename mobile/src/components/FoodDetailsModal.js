import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Image,
  ScrollView,
  Dimensions,
  TextInput,
  Platform,
  StatusBar,
  Share,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';
import FoodBannerCarousel, {
  FOOD_HERO_HORIZONTAL_INSET,
  FOOD_HERO_VERTICAL_INSET,
  getActiveFoodBanners,
} from './FoodBannerCarousel';

const { width } = Dimensions.get('window');
const FOOD_ORANGE = '#FF6A00';

function getFoodHotelId(food) {
  const hotel = food?.hotel;
  const hotelReference = hotel && typeof hotel === 'object'
    ? hotel.id || hotel._id || hotel.hotelId || hotel.hotel_id
    : hotel;
  const hotelId = food?.hotelId || food?.hotel_id || hotelReference;
  return hotelId == null ? '' : String(hotelId).trim();
}

export default function FoodDetailsModal({
  visible,
  onClose,
  food,
  onAddToCart,
}) {
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [quantity, setQuantity] = useState(1);
  const [selectedAddonIds, setSelectedAddonIds] = useState([]);
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [imgErrors, setImgErrors] = useState({});
  const [hotelBanners, setHotelBanners] = useState([]);
  const bannerCacheRef = useRef({});
  const activeHotelBanners = useMemo(() => getActiveFoodBanners(hotelBanners), [hotelBanners]);

  const images = useMemo(() => {
    if (!food) return [];
    const list = [];
    if (Array.isArray(food.images) && food.images.length > 0) {
      food.images.forEach((u) => { if (u) list.push(u); });
    }
    const primary = food.image || food.image_url;
    if (primary && !list.includes(primary)) {
      list.unshift(primary);
    }
    return list;
  }, [food]);

  const addons = useMemo(() => {
    if (!food) return [];
    const raw = food.addons || food.addOns || [];
    return Array.isArray(raw) ? raw : [];
  }, [food]);

  useEffect(() => {
    if (visible && food) {
      setQuantity(1);
      setSelectedAddonIds([]);
      setSpecialInstructions('');
      setActiveImageIdx(0);
      setImgErrors({});
    }
  }, [visible, food]);

  const foodHotelId = getFoodHotelId(food);

  useEffect(() => {
    if (!visible || !food || !__DEV__) return;
    console.log('[FoodDetails] Opening food details:', {
      foodId: food.id || food._id || food.food_id || null,
      hotelId: foodHotelId || null,
      hotelIdFields: {
        hotelId: food.hotelId || null,
        hotel_id: food.hotel_id || null,
        hotel: food.hotel || null,
      },
    });
  }, [visible, food, foodHotelId]);

  useEffect(() => {
    if (!visible || !food) return;
    if (!foodHotelId) {
      setHotelBanners([]);
      if (__DEV__) {
        console.warn('[FoodDetails] Food banners not requested: selected food has no hotelId, hotel_id, or hotel reference.');
      }
      return;
    }

    if (bannerCacheRef.current[foodHotelId]) {
      setHotelBanners(bannerCacheRef.current[foodHotelId]);
    } else {
      setHotelBanners([]);
    }

    const controller = new AbortController();
    mobileApi
      .getFoodBanners(foodHotelId, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(res?.banners)) {
          throw new Error('Food banner API response did not contain a banners array.');
        }
        const list = res.banners;
        bannerCacheRef.current[foodHotelId] = list;
        setHotelBanners(list);
        if (__DEV__ && list.length === 0) {
          console.info(`[FoodDetails] No banners returned for hotel ${foodHotelId}; carousel will be hidden.`);
        }
      })
      .catch((err) => {
        if (err.name === 'AbortError' || err.isCancelled || controller.signal.aborted) return;
        console.warn(`[FoodDetails] Could not load food banners for hotel ${foodHotelId}:`, err.message);
      });

    return () => controller.abort();
  }, [visible, foodHotelId]);

  if (!food) return null;

  const hotelName = food.hotel?.name || food.hotelName;
  const rating = food.rating != null ? Number(food.rating).toFixed(1) : null;
  const reviewsCount = food.reviewsCount ?? food.reviews_count ?? food.reviewCount ?? null;
  const hasVegFlag = typeof food.isVegetarian === 'boolean';
  const isAvailable = food.isAvailable !== false;

  const selectedAddons = addons.filter((a, idx) =>
    selectedAddonIds.includes(String(a.id || a._id || a.name || idx))
  );
  const addonsUnitPrice = selectedAddons.reduce((sum, a) => sum + (Number(a.price) || 0), 0);
  const effectiveBasePrice = Number(food.discountedPrice ?? food.price) || 0;
  const originalBasePrice = Number(food.originalPrice ?? food.price) || 0;
  const foodDiscountPct = Number(food.discountPercentage || 0);
  const foodDiscountAmt = Number(food.discountAmount || 0);
  const unitPrice = effectiveBasePrice + addonsUnitPrice;
  const finalPrice = Math.round(unitPrice * quantity * 100) / 100;

  const toggleAddon = (addon, idx) => {
    const key = String(addon.id || addon._id || addon.name || idx);
    setSelectedAddonIds((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleShare = async () => {
    try {
      await Share.share({
        message: `${food.name}${hotelName ? ` at ${hotelName}` : ''} — ₹${food.price} on Bengal Stay`,
      });
    } catch (_) {}
  };

  const handleConfirmAdd = () => {
    if (!isAvailable || !onAddToCart) return;
    onAddToCart(food, quantity, {
      selectedAddons,
      specialInstructions,
    });
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#FFFFFF' }]}>
        <StatusBar barStyle="light-content" />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Image / Carousel with Back & Share overlay */}
          <View style={styles.imageSection}>
            {activeHotelBanners.length > 0 ? (
              <FoodBannerCarousel
                banners={activeHotelBanners}
                isActive={visible}
                onBannerPress={handleConfirmAdd}
                containerWidth={width}
                containerHeight={width * 0.72}
                hero
              />
            ) : images.length > 0 ? (
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(e) => {
                  const idx = Math.round(e.nativeEvent.contentOffset.x / width);
                  setActiveImageIdx(idx);
                }}
              >
                {images.map((uri, idx) => (
                  imgErrors[idx] ? (
                    <View key={idx} style={[styles.image, styles.placeholder]}>
                      <Ionicons name="restaurant-outline" size={64} color={FOOD_ORANGE} />
                    </View>
                  ) : (
                    <Image
                      key={idx}
                      source={{ uri }}
                      style={styles.image}
                      onError={() => setImgErrors((prev) => ({ ...prev, [idx]: true }))}
                    />
                  )
                ))}
              </ScrollView>
            ) : (
              <View style={[styles.image, styles.placeholder]}>
                <Ionicons name="restaurant-outline" size={64} color={FOOD_ORANGE} />
              </View>
            )}

            {/* Back & Share overlay buttons */}
            <View style={[styles.topOverlayBar, { top: insets.top + 8 }]}>
              <TouchableOpacity style={styles.overlayCircleBtn} onPress={onClose} activeOpacity={0.85}>
                <Ionicons name="arrow-back" size={20} color="#1E293B" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.overlayCircleBtn} onPress={handleShare} activeOpacity={0.85}>
                <Ionicons name="share-social-outline" size={20} color="#1E293B" />
              </TouchableOpacity>
            </View>

            {/* Carousel dots when multiple images exist */}
            {activeHotelBanners.length === 0 && images.length > 1 ? (
              <View style={styles.dotsRow}>
                {images.map((_, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.dot,
                      activeImageIdx === idx ? styles.dotActive : styles.dotInactive,
                    ]}
                  />
                ))}
              </View>
            ) : null}
          </View>

          <View style={styles.body}>
            {/* Name, Veg badge, Price */}
            <View style={styles.titleRow}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <View style={styles.nameBadgeRow}>
                  {hasVegFlag ? (
                    <View style={[styles.vegBadge, { borderColor: food.isVegetarian ? '#16A34A' : '#DC2626' }]}>
                      <View style={[styles.vegDot, { backgroundColor: food.isVegetarian ? '#16A34A' : '#DC2626' }]} />
                    </View>
                  ) : null}
                  <Text style={[styles.title, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
                    {food.name}
                  </Text>
                </View>

                {hotelName ? (
                  <View style={styles.hotelRow}>
                    <Ionicons name="business-outline" size={14} color={FOOD_ORANGE} style={{ marginRight: 5 }} />
                    <Text style={styles.hotelName}>{hotelName}</Text>
                  </View>
                ) : null}
              </View>

              <View style={{ alignItems: 'flex-end' }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                  {foodDiscountPct > 0 && originalBasePrice > effectiveBasePrice ? (
                    <Text style={{ fontSize: 13, color: '#94A3B8', textDecorationLine: 'line-through', fontWeight: '600' }}>
                      ₹{originalBasePrice}
                    </Text>
                  ) : null}
                  <Text style={styles.priceText}>₹{effectiveBasePrice}</Text>
                </View>
                {foodDiscountPct > 0 && foodDiscountAmt > 0 ? (
                  <Text style={{ fontSize: 11, color: '#16A34A', fontWeight: '700' }}>
                    {foodDiscountPct}% OFF · Save ₹{foodDiscountAmt}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Category & Actual Rating / Review Count */}
            <View style={styles.metaRow}>
              <Text style={styles.categoryText}>
                {food.cuisine ? `${food.category} · ${food.cuisine}` : food.category}
              </Text>
              {rating ? (
                <View style={styles.ratingPill}>
                  <Ionicons name="star" size={13} color="#F59E0B" />
                  <Text style={styles.ratingText}>
                    {' '}{rating}{reviewsCount ? ` (${reviewsCount})` : ''}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Description */}
            {food.description ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
                  Description
                </Text>
                <Text style={[styles.descriptionText, { color: isDark ? '#CBD5E1' : '#64748B' }]}>
                  {food.description}
                </Text>
              </View>
            ) : null}

            {/* Quantity Selector */}
            <View style={[styles.quantityCard, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: isDark ? '#334155' : '#E2E8F0' }]}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1E293B', marginBottom: 0 }]}>
                Quantity
              </Text>
              <View style={styles.qtyControls}>
                <TouchableOpacity
                  style={[styles.qtyBtnOutline, { borderColor: FOOD_ORANGE }]}
                  onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                  activeOpacity={0.8}
                >
                  <Ionicons name="remove" size={18} color={FOOD_ORANGE} />
                </TouchableOpacity>
                <Text style={[styles.qtyValue, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
                  {quantity}
                </Text>
                <TouchableOpacity
                  style={[styles.qtyBtnFilled, { backgroundColor: FOOD_ORANGE }]}
                  onPress={() => setQuantity((q) => q + 1)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="add" size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Optional Add-ons (when present on item) */}
            {addons.length > 0 ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
                  Optional Add-ons
                </Text>
                {addons.map((addon, idx) => {
                  const key = String(addon.id || addon._id || addon.name || idx);
                  const checked = selectedAddonIds.includes(key);
                  return (
                    <TouchableOpacity
                      key={key}
                      style={[
                        styles.addonRow,
                        {
                          backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                          borderColor: checked ? FOOD_ORANGE : (isDark ? '#334155' : '#E2E8F0'),
                        },
                      ]}
                      onPress={() => toggleAddon(addon, idx)}
                      activeOpacity={0.85}
                    >
                      <View style={styles.addonLeft}>
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={checked ? FOOD_ORANGE : '#94A3B8'}
                          style={{ marginRight: 10 }}
                        />
                        <Text style={[styles.addonName, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
                          {addon.name}
                        </Text>
                      </View>
                      <Text style={styles.addonPrice}>+₹{addon.price || 0}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            {/* Special Instructions */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#1E293B' }]}>
                Special Instructions
              </Text>
              <TextInput
                style={[
                  styles.instructionsInput,
                  {
                    backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                    borderColor: isDark ? '#334155' : '#E2E8F0',
                    color: isDark ? '#F8FAFC' : '#1E293B',
                  },
                ]}
                placeholder="Add cooking preference, spice level, or allergy note..."
                placeholderTextColor="#94A3B8"
                multiline
                value={specialInstructions}
                onChangeText={setSpecialInstructions}
              />
            </View>
          </View>
        </ScrollView>

        {/* Fixed Bottom Orange Add to Cart Bar */}
        <View style={[styles.footer, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderTopColor: isDark ? '#334155' : '#EDF2F7' }]}>
          <TouchableOpacity
            style={[styles.addToCartButton, !isAvailable && styles.disabledButton]}
            onPress={handleConfirmAdd}
            disabled={!isAvailable}
            activeOpacity={0.9}
          >
            <Ionicons name="cart-outline" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
            <Text style={styles.addToCartText}>
              {isAvailable ? `Add to Cart (${quantity}) · ₹${finalPrice}` : 'Currently Sold Out'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingBottom: 110 },
  imageSection: { position: 'relative', width, height: width * 0.72, backgroundColor: '#F1F5F9' },
  image: {
    width: Math.max(1, width - FOOD_HERO_HORIZONTAL_INSET * 2),
    height: Math.max(1, width * 0.72 - FOOD_HERO_VERTICAL_INSET * 2),
    marginHorizontal: FOOD_HERO_HORIZONTAL_INSET,
    marginVertical: FOOD_HERO_VERTICAL_INSET,
    borderRadius: 16,
    resizeMode: 'cover',
  },
  placeholder: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    overflow: 'hidden',
  },
  topOverlayBar: {
    position: 'absolute',
    top: 14,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  overlayCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  dotsRow: {
    position: 'absolute',
    bottom: 2,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: { height: 7, borderRadius: 4 },
  dotActive: { width: 18, backgroundColor: FOOD_ORANGE },
  dotInactive: { width: 7, backgroundColor: 'rgba(255,255,255,0.65)' },
  body: { padding: 20 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  nameBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  vegBadge: { width: 16, height: 16, borderWidth: 1.5, borderRadius: 3, justifyContent: 'center', alignItems: 'center' },
  vegDot: { width: 8, height: 8, borderRadius: 4 },
  title: { fontSize: 22, fontWeight: '800', flex: 1 },
  hotelRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  hotelName: { fontSize: 13, fontWeight: '700', color: FOOD_ORANGE },
  priceText: { fontSize: 22, fontWeight: '800', color: FOOD_ORANGE },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  categoryText: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  ratingPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  ratingText: { fontSize: 12, fontWeight: '700', color: '#1E293B' },
  section: { marginBottom: 18 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  descriptionText: { fontSize: 14, lineHeight: 21 },
  quantityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 18,
  },
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  qtyBtnOutline: { width: 34, height: 34, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  qtyBtnFilled: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  qtyValue: { fontSize: 16, fontWeight: '800', minWidth: 22, textAlign: 'center' },
  addonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.2,
    marginBottom: 8,
  },
  addonLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  addonName: { fontSize: 14, fontWeight: '600' },
  addonPrice: { fontSize: 13, fontWeight: '700', color: FOOD_ORANGE },
  instructionsInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    minHeight: 74,
    textAlignVertical: 'top',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'android' ? 16 : 20,
    borderTopWidth: 1,
  },
  addToCartButton: {
    backgroundColor: FOOD_ORANGE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 14,
    shadowColor: FOOD_ORANGE,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  disabledButton: { backgroundColor: '#94A3B8', shadowOpacity: 0 },
  addToCartText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
