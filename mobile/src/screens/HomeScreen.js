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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { BengalStayLogo } from '../components/BengalMotifs';
import HotelCard from '../components/HotelCard';
import HeroSlider from '../components/HeroSlider';
import DatePickerModal from '../components/DatePickerModal';
import FoodCard from '../components/FoodCard';
import FoodDetailsModal from '../components/FoodDetailsModal';
import { mobileApi } from '../services/api';

const { width } = Dimensions.get('window');

const DESTINATION_OPTIONS = ['Kolkata, West Bengal', 'New Digha, West Bengal', 'Old Digha, West Bengal'];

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
        setFoodItems(data.data || data.foods || []);
      }
    } catch (err) {
      if (err.name === 'AbortError' || err.isCancelled || signal?.aborted) {
        return;
      }
      console.warn('[HOME] Error fetching food:', err.message);
      if (seq === requestSeqRef.current.food) {
        setFoodError(err.message);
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
          {/* Header Row: Logo & Brand on Left, Notification on Right */}
          <View style={styles.headerRow}>
            <BengalStayLogo size={34} textColor={isDark ? '#38BDF8' : '#007A8C'} />
            <TouchableOpacity style={styles.bellButton} activeOpacity={0.8}>
              <Ionicons name="notifications-outline" size={24} color={isDark ? '#F8FAFC' : '#0C2340'} />
              <View style={styles.notificationDot} />
            </TouchableOpacity>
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
                  <FoodCard item={item} onPress={handleFoodPress} />
                )}
              />
            )}
          </View>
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
      />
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
});
