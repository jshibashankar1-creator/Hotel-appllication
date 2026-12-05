import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  FlatList,
  ActivityIndicator,
  Dimensions,
  Platform,
  RefreshControl,
  TextInput,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { useCart, getFoodId } from '../context/CartContext';
import { BengalStayLogo } from '../components/BengalMotifs';
import HotelCard from '../components/HotelCard';
import HeroSlider from '../components/HeroSlider';
import DatePickerModal from '../components/DatePickerModal';
import FoodCard from '../components/FoodCard';
import FoodDetailsModal from '../components/FoodDetailsModal';
import { mobileApi } from '../services/api';

const { width } = Dimensions.get('window');

const DESTINATION_OPTIONS = ['Kolkata, West Bengal', 'New Digha, West Bengal', 'Old Digha, West Bengal'];
const FOOD_CATEGORIES = ['All', 'Biryani', 'Indian', 'Chinese', 'Continental', 'Snacks', 'Beverages'];

export default function HomeScreen({ navigation }) {
  const { theme, isDark } = useTheme();
  const [hotels, setHotels] = useState([]);
  const [banners, setBanners] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hotelsError, setHotelsError] = useState(null);
  const [bannersLoading, setBannersLoading] = useState(false);
  const [favorites, setFavorites] = useState([]);

  // Sequence ref to prevent outdated responses from overwriting newer state
  const requestSeqRef = useRef({ hotels: 0, banners: 0, food: 0 });

  // Active Category: 'hotels' | 'food' (Matching Screenshot 1 segmented control)
  const [activeCategory, setActiveCategory] = useState('hotels');

  // Selected search state
  const [destPickerIdx, setDestPickerIdx] = useState(0);
  const selectedLocation = DESTINATION_OPTIONS[destPickerIdx];
  const selectedCity = selectedLocation.split(',')[0].trim();

  // Selected Area
  const [selectedArea, setSelectedArea] = useState('All local areas');

  const [foodItems, setFoodItems] = useState([]);
  const [foodLoading, setFoodLoading] = useState(false);
  const [foodError, setFoodError] = useState(null);
  const [selectedFood, setSelectedFood] = useState(null);
  const [isFoodModalVisible, setFoodModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Food Tab & Cart State
  const [foodSearchQuery, setFoodSearchQuery] = useState('');
  const [selectedFoodCategory, setSelectedFoodCategory] = useState('All');
  const [showAllFood, setShowAllFood] = useState(false);
  const [isCartVisible, setCartVisible] = useState(false);
  const {
    cart,
    cartCount,
    cartTotal,
    getCartQuantity,
    addToCart,
    updateCartQuantity,
    clearCart,
  } = useCart();

  // Search Parameters State
  const today = new Date();
  const defaultIn = new Date(today.getTime() + 86400000); // Tomorrow
  const defaultOut = new Date(today.getTime() + 86400000 * 3); // 2 nights later

  const [checkIn, setCheckIn] = useState(defaultIn);
  const [checkOut, setCheckOut] = useState(defaultOut);
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [isDatePickerVisible, setDatePickerVisible] = useState(false);

  const getLocalISODate = (d) => {
    if (!d) return '';
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const formatShortDate = (d) => {
    if (!d) return '';
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d.getDate()} ${monthNames[d.getMonth()]}`;
  };

  const calculateNights = () => {
    if (!checkIn || !checkOut) return 2;
    const diff = checkOut.getTime() - checkIn.getTime();
    const n = Math.ceil(diff / (1000 * 60 * 60 * 24));
    return n > 0 ? n : 1;
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchLiveHotels(controller.signal);
    fetchBanners(controller.signal);
    fetchFoodItems(controller.signal);

    return () => {
      controller.abort();
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    // Use Promise.allSettled so an aborted or failed endpoint never blocks the others
    await Promise.allSettled([
      fetchLiveHotels(),
      fetchBanners(),
      fetchFoodItems(),
    ]);
    setRefreshing(false);
  };

  async function fetchFoodItems(signal) {
    const seq = ++requestSeqRef.current.food;
    try {
      setFoodLoading(true);
      setFoodError(null);
      const data = await mobileApi.getFoodItems({ signal });
      if (signal?.aborted || seq !== requestSeqRef.current.food) return;
      if (data && data.success) {
        setFoodItems(Array.isArray(data.data) ? data.data : (Array.isArray(data.foods) ? data.foods : []));
      } else {
        throw new Error(data?.message || 'Invalid response from food API');
      }
    } catch (err) {
      if (err.name === 'AbortError' || err.isCancelled || signal?.aborted) {
        return;
      }
      const detailedMsg = err.status ? `HTTP ${err.status}: ${err.message}` : err.message;
      console.warn(`[HOME] Error fetching food (${detailedMsg})`);
      if (seq === requestSeqRef.current.food) {
        setFoodError(detailedMsg);
      }
    } finally {
      if (!signal?.aborted && seq === requestSeqRef.current.food) {
        setFoodLoading(false);
      }
    }
  }

  async function fetchBanners(signal) {
    const seq = ++requestSeqRef.current.banners;
    try {
      setBannersLoading(true);
      const data = await mobileApi.getBanners({}, { signal });
      if (signal?.aborted || seq !== requestSeqRef.current.banners) return;
      const bannerList = (data && (Array.isArray(data.banners) ? data.banners : (Array.isArray(data.data) ? data.data : []))) || [];
      const activeBanners = bannerList
        .filter(b => b && b.is_active !== false)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
      if (activeBanners.length > 0) {
        setBanners(activeBanners);
      }
    } catch (err) {
      if (err.name === 'AbortError' || err.isCancelled || signal?.aborted) {
        return;
      }
      console.warn('[HOME] Error fetching banners:', err.message);
    } finally {
      if (!signal?.aborted && seq === requestSeqRef.current.banners) {
        setBannersLoading(false);
      }
    }
  }

  async function fetchLiveHotels(signal) {
    const seq = ++requestSeqRef.current.hotels;
    try {
      setLoading(true);
      setHotelsError(null);
      console.log('[HOME] Fetching all hotels from backend...');
      const res = await mobileApi.searchHotels({}, { signal });
      if (signal?.aborted || seq !== requestSeqRef.current.hotels) return;
      console.log('[HOME] Response:', res?.count, 'hotels');
      if (res && res.hotels && res.hotels.length > 0) {
        const combined = res.hotels.map(h => ({
          ...h,
          coverImage: h.cover_image,
          pricePerNight: h.starting_price || h.price_per_night || 2400,
          currency: '₹',
          rating: h.rating || 4.8,
          reviewsCount: h.reviews_count || 128,
        }));
        setHotels(combined);
      }
    } catch (err) {
      if (err.name === 'AbortError' || err.isCancelled || signal?.aborted) {
        return;
      }
      console.warn('[HOME] API Error:', err.message);
      if (seq === requestSeqRef.current.hotels) {
        setHotelsError(err.message);
      }
    } finally {
      if (!signal?.aborted && seq === requestSeqRef.current.hotels) {
        setLoading(false);
      }
    }
  }

  // Cycle through destination options when user taps location selector
  const handleCycleDestination = () => {
    const nextIdx = (destPickerIdx + 1) % DESTINATION_OPTIONS.length;
    setDestPickerIdx(nextIdx);
  };

  // Main search handler: navigate to SearchScreen with real params
  const handleSearch = () => {
    navigation.navigate('Explore', {
      city: selectedCity,
      destination: selectedLocation,
      area: selectedArea,
      checkIn: getLocalISODate(checkIn),
      checkOut: getLocalISODate(checkOut),
      guests,
      rooms,
      nights: calculateNights(),
    });
  };

  const handleConfirmDates = (data) => {
    setCheckIn(data.checkInDate);
    setCheckOut(data.checkOutDate);
    if (data.guestsCount) setGuests(data.guestsCount);
    if (data.roomsCount) setRooms(data.roomsCount);
  };

  const handleFoodPress = (food) => {
    setSelectedFood(food);
    setFoodModalVisible(true);
  };

  const filteredFoodItems = useMemo(() => {
    let list = Array.isArray(foodItems) ? foodItems : [];

    if (selectedFoodCategory && selectedFoodCategory !== 'All') {
      const cat = selectedFoodCategory.toLowerCase();
      list = list.filter((item) => {
        const itemCat = (item.category || '').toLowerCase();
        const itemCuisine = (item.cuisine || '').toLowerCase();
        return itemCat === cat || itemCuisine === cat || itemCat.includes(cat) || itemCuisine.includes(cat);
      });
    }

    const q = foodSearchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((item) => {
        const name = (item.name || '').toLowerCase();
        const hotelName = (item.hotel?.name || item.hotelName || '').toLowerCase();
        const cuisine = (item.cuisine || '').toLowerCase();
        const category = (item.category || '').toLowerCase();
        return name.includes(q) || hotelName.includes(q) || cuisine.includes(q) || category.includes(q);
      });
    }

    return list;
  }, [foodItems, selectedFoodCategory, foodSearchQuery]);

  const displayedFoodItems = useMemo(() => {
    if (showAllFood || selectedFoodCategory !== 'All' || foodSearchQuery.trim() !== '') {
      return filteredFoodItems;
    }
    return filteredFoodItems.slice(0, 8);
  }, [filteredFoodItems, showAllFood, selectedFoodCategory, foodSearchQuery]);

  const handleViewAllFood = () => {
    setSelectedFoodCategory('All');
    setFoodSearchQuery('');
    setShowAllFood(true);
  };

  const toggleFavorite = (hotelId) => {
    setFavorites(prev =>
      prev.includes(hotelId) ? prev.filter(id => id !== hotelId) : [...prev, hotelId]
    );
  };

  // Dynamic carousel items: preferentially use active banners, fallback to featured hotels
  const carouselHotels = useMemo(() => {
    if (banners && banners.length > 0) {
      return banners;
    }
    if (hotels && hotels.length > 0) {
      return hotels
        .filter(h => h.coverImage || h.cover_image)
        .map(h => ({
          id: `carousel-${h.id}`,
          hotel_id: h.id,
          title: h.name,
          image_url: h.coverImage || h.cover_image,
          cover_image: h.coverImage || h.cover_image,
          hotel: h,
        }));
    }
    // High-quality Bengal heritage fallbacks matching screenshot 1
    return [
      {
        id: 'bengal-banner-1',
        title: 'Your little\nBengal escape',
        image_url: 'https://images.unsplash.com/photo-1558431382-27e303142255?auto=format&fit=crop&w=1200&q=80',
        discount_text: 'Save 10%',
      },
    ];
  }, [banners, hotels]);

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />

      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#007A8C" />
          }
        >
          {/* Header Row: Logo & Brand on Left, Cart Badge & Notification on Right */}
          <View style={styles.headerRow}>
            <BengalStayLogo size={34} textColor={isDark ? '#38BDF8' : '#007A8C'} />
            <View style={styles.headerActions}>
              {(activeCategory === 'food' || cartCount > 0) ? (
                <TouchableOpacity
                  style={styles.cartHeaderButton}
                  activeOpacity={0.85}
                  onPress={() => setCartVisible(true)}
                  accessibilityLabel="Open food cart"
                >
                  <Ionicons name="cart-outline" size={23} color={isDark ? '#F8FAFC' : '#0C2340'} />
                  {cartCount > 0 ? (
                    <View style={styles.cartBadge}>
                      <Text style={styles.cartBadgeText}>{cartCount}</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.bellButton} activeOpacity={0.8}>
                <Ionicons name="notifications-outline" size={24} color={isDark ? '#F8FAFC' : '#0C2340'} />
                <View style={styles.notificationDot} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Destination Selector Pill beneath header */}
          <View style={styles.locationContainer}>
            <TouchableOpacity
              style={[styles.locationPill, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}
              activeOpacity={0.85}
              onPress={handleCycleDestination}
            >
              <Ionicons name="location-sharp" size={18} color="#007A8C" style={styles.locationPinIcon} />
              <Text style={[styles.locationText, { color: isDark ? '#F8FAFC' : '#0C2340' }]} numberOfLines={1}>
                {selectedLocation}
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Hero Heading: "A comfortable stay.\nGreat local food." */}
          <View style={styles.heroHeadingContainer}>
            <Text style={[styles.heroHeadingStay, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              A comfortable stay.
            </Text>
            <Text style={styles.heroHeadingFood}>
              Great local food.
            </Text>
          </View>

          {/* Segmented Control: Hotels / Food */}
          <View style={styles.toggleRow}>
            <TouchableOpacity
              style={[
                styles.togglePill,
                activeCategory === 'hotels' ? styles.togglePillActive : styles.togglePillInactive,
                { backgroundColor: activeCategory === 'hotels' ? '#007A8C' : (isDark ? '#1E293B' : '#F1F5F9') }
              ]}
              activeOpacity={0.85}
              onPress={() => setActiveCategory('hotels')}
            >
              <Ionicons
                name="bed"
                size={18}
                color={activeCategory === 'hotels' ? '#FFFFFF' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text style={[
                styles.toggleText,
                { color: activeCategory === 'hotels' ? '#FFFFFF' : (isDark ? '#CBD5E1' : '#1E293B') }
              ]}>
                Hotels
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.togglePill,
                activeCategory === 'food' ? styles.togglePillActive : styles.togglePillInactive,
                { backgroundColor: activeCategory === 'food' ? '#007A8C' : (isDark ? '#1E293B' : '#F1F5F9') }
              ]}
              activeOpacity={0.85}
              onPress={() => setActiveCategory('food')}
            >
              <Ionicons
                name="restaurant"
                size={17}
                color={activeCategory === 'food' ? '#FFFFFF' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text style={[
                styles.toggleText,
                { color: activeCategory === 'food' ? '#FFFFFF' : (isDark ? '#CBD5E1' : '#1E293B') }
              ]}>
                Food
              </Text>
            </TouchableOpacity>
          </View>

          {activeCategory === 'hotels' ? (
            <>
              {/* Search Card (White rounded card with soft shadow) */}
              <View style={styles.searchCardContainer}>
            <View style={[styles.searchCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}>
              {/* Area selector */}
              <TouchableOpacity
                style={styles.areaRow}
                activeOpacity={0.8}
                onPress={() => {
                  setSelectedArea(prev => prev === 'All local areas' ? 'Riverside area' : 'All local areas');
                }}
              >
                <Text style={styles.inputFieldLabel}>Area</Text>
                <View style={styles.areaInputRow}>
                  <Ionicons name="location-outline" size={17} color="#007A8C" style={{ marginRight: 6 }} />
                  <Text style={[styles.areaValueText, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                    {selectedArea}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color="#64748B" style={{ marginLeft: 'auto' }} />
                </View>
              </TouchableOpacity>

              <View style={styles.cardDivider} />

              {/* 3-Column Dates & Guests Row */}
              <View style={styles.threeColumnRow}>
                {/* Check-in */}
                <TouchableOpacity
                  style={styles.columnItem}
                  activeOpacity={0.8}
                  onPress={() => setDatePickerVisible(true)}
                >
                  <Text style={styles.inputFieldLabel}>Check-in</Text>
                  <View style={styles.columnValueRow}>
                    <Ionicons name="calendar-outline" size={16} color="#007A8C" style={{ marginRight: 5 }} />
                    <Text style={[styles.columnValueText, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                      {formatShortDate(checkIn)}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.verticalDivider} />

                {/* Check-out */}
                <TouchableOpacity
                  style={styles.columnItem}
                  activeOpacity={0.8}
                  onPress={() => setDatePickerVisible(true)}
                >
                  <Text style={styles.inputFieldLabel}>Check-out</Text>
                  <View style={styles.columnValueRow}>
                    <Ionicons name="calendar-outline" size={16} color="#007A8C" style={{ marginRight: 5 }} />
                    <Text style={[styles.columnValueText, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                      {formatShortDate(checkOut)}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.verticalDivider} />

                {/* Guests */}
                <TouchableOpacity
                  style={[styles.columnItem, { flex: 1.2 }]}
                  activeOpacity={0.8}
                  onPress={() => setDatePickerVisible(true)}
                >
                  <Text style={styles.inputFieldLabel}>Guests</Text>
                  <View style={styles.columnValueRow}>
                    <Ionicons name="person-outline" size={15} color="#007A8C" style={{ marginRight: 5 }} />
                    <Text style={[styles.columnValueText, { color: isDark ? '#F8FAFC' : '#0C2340' }]} numberOfLines={1}>
                      {guests} adults · {rooms} room
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Search Hotels Button */}
              <TouchableOpacity
                style={styles.searchHotelsButton}
                activeOpacity={0.9}
                onPress={handleSearch}
              >
                <Ionicons name="search" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.searchHotelsButtonText}>Search Hotels</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Promotional Banner Carousel */}
          <View style={styles.bannerWrapper}>
            <HeroSlider
              data={carouselHotels}
              navigation={navigation}
              loading={bannersLoading && hotels.length === 0}
            />
          </View>

          {/* Popular Stays Section */}
          <View style={styles.sectionContainer}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Popular stays
              </Text>
              <TouchableOpacity
                style={styles.viewAllRow}
                onPress={() => navigation.navigate('Explore', { city: selectedCity })}
              >
                <Text style={styles.viewAllText}>View all</Text>
                <Ionicons name="chevron-forward" size={14} color="#007A8C" style={{ marginLeft: 2 }} />
              </TouchableOpacity>
            </View>

            {loading ? (
              <ActivityIndicator color="#007A8C" size="large" style={{ marginVertical: 24 }} />
            ) : (
              <FlatList
                data={hotels}
                keyExtractor={item => String(item.id || item._id)}
                scrollEnabled={false}
                renderItem={({ item }) => (
                  <HotelCard
                    hotel={item}
                    nights={calculateNights()}
                    onPress={() => {
                      const hotelId = item?.id || item?._id;
                      if (!hotelId) return;
                      navigation.navigate('HotelDetails', { id: hotelId, hotel: item });
                    }}
                    isFavorite={favorites.includes(item.id || item._id)}
                    onToggleFavorite={toggleFavorite}
                  />
                )}
                ListEmptyComponent={
                  <View style={styles.emptyContainer}>
                    <Text style={{ color: '#64748B', textAlign: 'center' }}>
                      {hotelsError ? hotelsError : 'No hotels found. Pull to refresh.'}
                    </Text>
                  </View>
                }
              />
            )}
          </View>

          {/* Bengali Flavours Nearby Section */}
          <View style={[styles.sectionContainer, { marginTop: 12 }]}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Bengali flavours nearby
              </Text>
              <TouchableOpacity style={styles.viewAllRow} onPress={() => setActiveCategory('food')}>
                <Text style={styles.viewAllText}>View all</Text>
                <Ionicons name="chevron-forward" size={14} color="#007A8C" style={{ marginLeft: 2 }} />
              </TouchableOpacity>
            </View>

            {foodLoading ? (
              <View style={{ padding: 20, alignItems: 'center' }}>
                <ActivityIndicator color="#007A8C" size="large" />
                <Text style={{ marginTop: 8, color: '#64748B' }}>Discovering local flavours...</Text>
              </View>
            ) : foodError || foodItems.length === 0 ? (
              <View style={styles.emptyFoodBox}>
                <Ionicons name="restaurant-outline" size={24} color="#64748B" />
                <Text style={{ color: '#64748B', marginTop: 6, fontSize: 13 }}>
                  Bengali delicacies freshly prepared on request
                </Text>
              </View>
            ) : (
              <FlatList
                data={foodItems}
                keyExtractor={item => String(item._id || item.id || Math.random())}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingLeft: 4, paddingRight: 16 }}
                renderItem={({ item }) => (
                  <FoodCard
                    item={item}
                    onPress={handleFoodPress}
                    onAddToCart={addToCart}
                    onUpdateQuantity={updateCartQuantity}
                    cartQuantity={getCartQuantity(item)}
                  />
                )}
              />
            )}
          </View>
            </>
          ) : (
            <>
              {/* Food Search Card (Matching existing Search Card design) */}
              <View style={styles.searchCardContainer}>
                <View style={[styles.searchCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}>
                  <Text style={styles.inputFieldLabel}>Search dishes, hotels, or cuisines</Text>
                  <View style={[styles.foodSearchInputWrap, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: isDark ? '#334155' : '#E2E8F0' }]}>
                    <Ionicons name="search" size={18} color="#007A8C" style={{ marginRight: 8 }} />
                    <TextInput
                      style={[styles.foodSearchInput, { color: isDark ? '#F8FAFC' : '#0C2340' }]}
                      placeholder="Search biryani, hotel name, Chinese..."
                      placeholderTextColor="#94A3B8"
                      value={foodSearchQuery}
                      onChangeText={setFoodSearchQuery}
                      returnKeyType="search"
                    />
                    {foodSearchQuery.length > 0 ? (
                      <TouchableOpacity
                        onPress={() => setFoodSearchQuery('')}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="close-circle" size={18} color="#94A3B8" />
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {cartCount > 0 ? (
                    <TouchableOpacity
                      style={styles.inlineCartBar}
                      activeOpacity={0.85}
                      onPress={() => setCartVisible(true)}
                    >
                      <View style={styles.inlineCartLeft}>
                        <Ionicons name="cart" size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                        <Text style={styles.inlineCartText}>
                          {cartCount} {cartCount === 1 ? 'item' : 'items'} in cart · ₹{cartTotal}
                        </Text>
                      </View>
                      <Text style={styles.inlineCartAction}>View Cart ›</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              {/* Food Categories */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.foodCategoriesRow}
              >
                {FOOD_CATEGORIES.map((category) => {
                  const isActive = selectedFoodCategory === category;
                  return (
                    <TouchableOpacity
                      key={category}
                      style={[
                        styles.foodCategoryChip,
                        isActive
                          ? styles.foodCategoryChipActive
                          : [
                              styles.foodCategoryChipInactive,
                              {
                                backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                                borderColor: isDark ? '#334155' : '#E2E8F0',
                              },
                            ],
                      ]}
                      activeOpacity={0.85}
                      onPress={() => setSelectedFoodCategory(category)}
                    >
                      <Text
                        style={[
                          styles.foodCategoryChipText,
                          { color: isActive ? '#FFFFFF' : (isDark ? '#CBD5E1' : '#0C2340') },
                        ]}
                      >
                        {category}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Food from All Hotels Section */}
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                    Food from all hotels
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <TouchableOpacity onPress={() => navigation.navigate('MyFoodOrders')}>
                      <Text style={styles.viewAllText}>My Orders</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.viewAllRow} onPress={handleViewAllFood}>
                      <Text style={styles.viewAllText}>View all</Text>
                      <Ionicons name="chevron-forward" size={14} color="#007A8C" style={{ marginLeft: 2 }} />
                    </TouchableOpacity>
                  </View>
                </View>

                {foodLoading ? (
                  <View style={styles.foodStateBox}>
                    <ActivityIndicator color="#007A8C" size="large" />
                    <Text style={styles.foodStateText}>Discovering food from all hotels...</Text>
                  </View>
                ) : foodError ? (
                  <View style={[styles.foodStateBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                    <Ionicons name="alert-circle-outline" size={28} color="#D9531E" />
                    <Text style={[styles.foodStateTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                      Could not load food menu
                    </Text>
                    <Text style={styles.foodStateText}>{foodError}</Text>
                    <TouchableOpacity style={styles.retryButton} onPress={() => fetchFoodItems()}>
                      <Text style={styles.retryButtonText}>Retry</Text>
                    </TouchableOpacity>
                  </View>
                ) : foodItems.length === 0 ? (
                  <View style={[styles.foodStateBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                    <Ionicons name="restaurant-outline" size={28} color="#64748B" />
                    <Text style={[styles.foodStateTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                      No food items available
                    </Text>
                    <Text style={styles.foodStateText}>
                      Partner hotel kitchens will appear here once dishes are published.
                    </Text>
                    <TouchableOpacity style={styles.retryButton} onPress={() => fetchFoodItems()}>
                      <Text style={styles.retryButtonText}>Refresh</Text>
                    </TouchableOpacity>
                  </View>
                ) : displayedFoodItems.length === 0 ? (
                  <View style={[styles.foodStateBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                    <Ionicons name="search-outline" size={28} color="#64748B" />
                    <Text style={[styles.foodStateTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                      No dishes match your search
                    </Text>
                    <Text style={styles.foodStateText}>
                      Try a different dish, hotel name, or category.
                    </Text>
                    <TouchableOpacity style={styles.retryButton} onPress={handleViewAllFood}>
                      <Text style={styles.retryButtonText}>Clear filters</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <FlatList
                    data={displayedFoodItems}
                    keyExtractor={item => String(item._id || item.id || Math.random())}
                    scrollEnabled={false}
                    renderItem={({ item }) => (
                      <FoodCard
                        item={item}
                        fullWidth
                        onPress={handleFoodPress}
                        onAddToCart={addToCart}
                        onUpdateQuantity={updateCartQuantity}
                        cartQuantity={getCartQuantity(item)}
                      />
                    )}
                  />
                )}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      {/* Date Picker Modal */}
      <DatePickerModal
        visible={isDatePickerVisible}
        onClose={() => setDatePickerVisible(false)}
        initialCheckIn={checkIn}
        initialCheckOut={checkOut}
        initialGuests={guests}
        initialRooms={rooms}
        destinationName={selectedLocation}
        onConfirm={handleConfirmDates}
      />

      {/* Food Details Modal */}
      <FoodDetailsModal
        visible={isFoodModalVisible}
        onClose={() => setFoodModalVisible(false)}
        food={selectedFood}
        onAddToCart={addToCart}
        onUpdateQuantity={updateCartQuantity}
        cartQuantity={selectedFood ? getCartQuantity(selectedFood) : 0}
      />

      {/* Food Cart Modal */}
      <Modal
        visible={isCartVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCartVisible(false)}
      >
        <SafeAreaView style={[styles.cartModalContainer, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
          <View style={[styles.cartModalHeader, { borderBottomColor: isDark ? '#334155' : '#EDF2F7' }]}>
            <Text style={[styles.cartModalTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              Your Food Cart ({cartCount})
            </Text>
            <TouchableOpacity onPress={() => setCartVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={24} color={isDark ? '#F8FAFC' : '#0C2340'} />
            </TouchableOpacity>
          </View>

          {cart.length === 0 ? (
            <View style={styles.cartEmptyContainer}>
              <Ionicons name="cart-outline" size={48} color="#94A3B8" />
              <Text style={[styles.cartEmptyTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Your cart is empty
              </Text>
              <Text style={styles.cartEmptySub}>
                Add dishes from any hotel in the Food tab to get started.
              </Text>
            </View>
          ) : (
            <>
              <ScrollView contentContainerStyle={styles.cartListContent}>
                {cart.map(({ item, quantity }) => {
                  const id = getFoodId(item);
                  const hotelName = item.hotel?.name || item.hotelName || 'Partner Hotel';
                  return (
                    <View
                      key={id}
                      style={[
                        styles.cartItemCard,
                        {
                          backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                          borderColor: isDark ? '#334155' : '#EDF2F7',
                        },
                      ]}
                    >
                      <View style={styles.cartItemInfo}>
                        <Text style={[styles.cartItemName, { color: isDark ? '#F8FAFC' : '#0C2340' }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.cartItemHotel} numberOfLines={1}>{hotelName}</Text>
                        <Text style={styles.cartItemPrice}>₹{(Number(item.price) || 0) * quantity}</Text>
                      </View>
                      <View style={styles.cartStepper}>
                        <TouchableOpacity
                          style={styles.cartStepperBtn}
                          onPress={() => updateCartQuantity(item, -1)}
                        >
                          <Ionicons name="remove" size={15} color="#FFFFFF" />
                        </TouchableOpacity>
                        <Text style={styles.cartStepperQty}>{quantity}</Text>
                        <TouchableOpacity
                          style={styles.cartStepperBtn}
                          onPress={() => addToCart(item)}
                        >
                          <Ionicons name="add" size={15} color="#FFFFFF" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              <View style={[styles.cartModalFooter, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderTopColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <View style={styles.cartTotalRow}>
                  <Text style={[styles.cartTotalLabel, { color: isDark ? '#CBD5E1' : '#475569' }]}>
                    Total ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                  </Text>
                  <Text style={styles.cartTotalValue}>₹{cartTotal}</Text>
                </View>
                <View style={styles.cartFooterButtons}>
                  <TouchableOpacity style={styles.clearCartButton} onPress={clearCart}>
                    <Text style={styles.clearCartButtonText}>Clear</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.continueCartButton}
                    onPress={() => {
                      setCartVisible(false);
                      navigation.navigate('FoodCheckout');
                    }}
                  >
                    <Text style={styles.continueCartButtonText}>Done · Checkout</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 12,
    paddingBottom: 110, // Safe clearance above bottom tab bar
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notificationDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D9531E', // Orange unread dot matching Screenshot 1
  },
  locationContainer: {
    marginBottom: 16,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  locationPinIcon: {
    marginRight: 8,
  },
  locationText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  heroHeadingContainer: {
    marginBottom: 18,
    marginTop: 4,
  },
  heroHeadingStay: {
    fontSize: 32,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.5,
    lineHeight: 38,
  },
  heroHeadingFood: {
    fontSize: 32,
    fontWeight: '800',
    fontFamily: 'serif',
    color: '#D9531E', // Orange line matching Screenshot 1
    letterSpacing: -0.5,
    lineHeight: 38,
  },
  toggleRow: {
    flexDirection: 'row',
    marginBottom: 18,
    gap: 10,
  },
  togglePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 24,
  },
  togglePillActive: {
    shadowColor: '#007A8C',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  togglePillInactive: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '700',
  },
  searchCardContainer: {
    marginBottom: 18,
  },
  searchCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 14,
    elevation: 4,
  },
  areaRow: {
    paddingVertical: 4,
  },
  inputFieldLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
    marginBottom: 3,
  },
  areaInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  areaValueText: {
    fontSize: 14,
    fontWeight: '600',
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#EDF2F7',
    marginVertical: 12,
  },
  threeColumnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  columnItem: {
    flex: 1,
  },
  columnValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  columnValueText: {
    fontSize: 13,
    fontWeight: '700',
  },
  verticalDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#EDF2F7',
    marginHorizontal: 8,
  },
  searchHotelsButton: {
    backgroundColor: '#007A8C',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    shadowColor: '#007A8C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  searchHotelsButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  bannerWrapper: {
    marginBottom: 20,
  },
  sectionContainer: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    fontFamily: 'serif',
  },
  viewAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  viewAllText: {
    color: '#007A8C',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  emptyFoodBox: {
    padding: 20,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDF2F7',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cartHeaderButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cartBadge: {
    position: 'absolute',
    top: 4,
    right: 3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#D9531E',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cartBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  foodSearchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    marginTop: 4,
  },
  foodSearchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 0,
  },
  inlineCartBar: {
    marginTop: 12,
    backgroundColor: '#007A8C',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  inlineCartLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineCartText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  inlineCartAction: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  foodCategoriesRow: {
    paddingBottom: 16,
    gap: 8,
  },
  foodCategoryChip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
  },
  foodCategoryChipActive: {
    backgroundColor: '#007A8C',
    borderColor: '#007A8C',
  },
  foodCategoryChipInactive: {
    borderWidth: 1,
  },
  foodCategoryChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  foodStateBox: {
    padding: 24,
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    backgroundColor: '#FFFFFF',
  },
  foodStateTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 4,
  },
  foodStateText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },
  retryButton: {
    marginTop: 14,
    backgroundColor: '#007A8C',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 12,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  cartModalContainer: {
    flex: 1,
  },
  cartModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  cartModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'serif',
  },
  cartEmptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  cartEmptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 6,
  },
  cartEmptySub: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  cartListContent: {
    padding: 16,
    gap: 12,
  },
  cartItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  cartItemInfo: {
    flex: 1,
    marginRight: 12,
  },
  cartItemName: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  cartItemHotel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#007A8C',
    marginBottom: 4,
  },
  cartItemPrice: {
    fontSize: 14,
    fontWeight: '800',
    color: '#007A8C',
  },
  cartStepper: {
    backgroundColor: '#007A8C',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 10,
  },
  cartStepperBtn: {
    padding: 2,
  },
  cartStepperQty: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    minWidth: 16,
    textAlign: 'center',
  },
  cartModalFooter: {
    padding: 16,
    borderTopWidth: 1,
  },
  cartTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  cartTotalLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  cartTotalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#007A8C',
  },
  cartFooterButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  clearCartButton: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearCartButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  continueCartButton: {
    flex: 1,
    backgroundColor: '#007A8C',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueCartButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
