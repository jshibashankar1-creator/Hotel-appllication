import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Dimensions,
  Platform,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';
import HotelBannerCarousel from '../components/HotelBannerCarousel';
import FoodCard from '../components/FoodCard';
import FoodDetailsModal from '../components/FoodDetailsModal';
import { useCart, getFoodId } from '../context/CartContext';

const HOTEL_FOOD_CATEGORIES = ['All', 'Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Beverages'];

const { width } = Dimensions.get('window');

// Professional amenity icon mapper matching Bengal Stay icon standards
function getAmenityIcon(name = '') {
  const lower = name.toLowerCase();
  if (lower.includes('wifi') || lower.includes('wi-fi') || lower.includes('internet')) {
    return 'wifi';
  }
  if (lower.includes('pool') || lower.includes('swim') || lower.includes('wave')) {
    return 'water-outline';
  }
  if (lower.includes('beach') || lower.includes('sea') || lower.includes('umbrella') || lower.includes('ocean')) {
    return 'umbrella-outline';
  }
  if (lower.includes('spa') || lower.includes('wellness') || lower.includes('ayurvedic') || lower.includes('massage')) {
    return 'sparkles-outline';
  }
  if (lower.includes('restaurant') || lower.includes('dining') || lower.includes('food') || lower.includes('cuisine') || lower.includes('seafood')) {
    return 'restaurant-outline';
  }
  if (lower.includes('parking') || lower.includes('valet') || lower.includes('car')) {
    return 'car-outline';
  }
  if (lower.includes('ac') || lower.includes('air conditioning') || lower.includes('cool') || lower.includes('snow') || lower.includes('climate')) {
    return 'snow-outline';
  }
  if (lower.includes('room service') || lower.includes('service') || lower.includes('bell') || lower.includes('concierge')) {
    return 'notifications-outline';
  }
  if (lower.includes('gym') || lower.includes('fitness') || lower.includes('workout')) {
    return 'fitness-outline';
  }
  if (lower.includes('bar') || lower.includes('lounge') || lower.includes('wine')) {
    return 'wine-outline';
  }
  if (lower.includes('breakfast') || lower.includes('coffee') || lower.includes('cafe')) {
    return 'cafe-outline';
  }
  return 'checkmark-circle-outline';
}

export default function HotelDetailsScreen({ route, navigation }) {
  const { theme, isDark } = useTheme();
  const hotelParam = route.params?.hotel;
  const hotelId = route.params?.id || route.params?.hotelId || hotelParam?.id || hotelParam?._id;
  const passedDates = route.params?.bookingDates || {};

  const today = new Date();
  const defaultIn = passedDates.checkInDate || new Date(today.getTime() + 86400000);
  const defaultOut = passedDates.checkOutDate || new Date(today.getTime() + 86400000 * 4);

  const getLocalISODate = (d) => {
    if (!d) return '';
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [bookingDates] = useState({
    checkInDate: defaultIn,
    checkOutDate: defaultOut,
    formattedCheckIn: passedDates.formattedCheckIn || `${defaultIn.getDate()} ${defaultIn.toLocaleString('en-US', { month: 'short' })}`,
    formattedCheckOut: passedDates.formattedCheckOut || `${defaultOut.getDate()} ${defaultOut.toLocaleString('en-US', { month: 'short' })}`,
    isoCheckIn: passedDates.isoCheckIn || getLocalISODate(defaultIn),
    isoCheckOut: passedDates.isoCheckOut || getLocalISODate(defaultOut),
    guestsCount: passedDates.guestsCount || 2,
    roomsCount: passedDates.roomsCount || 1,
    nightsCount: passedDates.nightsCount || 3,
  });

  const [isFavorite, setIsFavorite] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [fullHotel, setFullHotel] = useState(hotelParam || null);
  const [loading, setLoading] = useState(!hotelParam && Boolean(hotelId));
  const [fetchError, setFetchError] = useState(null);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [hotelBanners, setHotelBanners] = useState([]);
  const [activeTab, setActiveTab] = useState('Overview');
  const [hotelFoodItems, setHotelFoodItems] = useState([]);
  const [hotelFoodLoading, setHotelFoodLoading] = useState(false);
  const [hotelFoodError, setHotelFoodError] = useState(null);
  const [selectedFoodCategory, setSelectedFoodCategory] = useState('All');
  const [showAllHotelFood, setShowAllHotelFood] = useState(false);
  const [selectedFood, setSelectedFood] = useState(null);
  const [isFoodModalVisible, setFoodModalVisible] = useState(false);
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

  const mainScrollViewRef = useRef(null);
  const roomsSectionY = useRef(0);
  const foodSectionY = useRef(0);
  const amenitiesSectionY = useRef(0);
  const reviewsSectionY = useRef(0);

  useEffect(() => {
    async function fetchDetails() {
      if (!hotelId) return;
      try {
        setLoading(true);
        setFetchError(null);
        const res = await mobileApi.getHotelDetails(hotelId);
        if (res && res.hotel) {
          setFullHotel(res.hotel);
          if (res.hotel.rooms && res.hotel.rooms.length > 0) {
            setSelectedRoom(res.hotel.rooms[0]);
          }
        } else {
          setFetchError('Hotel details not found');
        }
      } catch (err) {
        if (err.name === 'AbortError' || err.isCancelled) return;
        console.warn('[HotelDetails] Failed to fetch hotel details:', err.message);
        if (!fullHotel) {
          setFetchError(err.message || 'Failed to load hotel details.');
        }
      } finally {
        setLoading(false);
      }
    }
    fetchDetails();
  }, [hotelId]);

  useEffect(() => {
    async function fetchHotelBanners() {
      if (!hotelId) return;
      try {
        const res = await mobileApi.getBanners({ hotel_id: hotelId });
        const list = Array.isArray(res?.banners) ? res.banners : [];
        const matched = list.filter(b => 
          b && 
          b.is_active !== false && 
          String(b.hotel_id) === String(hotelId)
        );
        setHotelBanners(matched);
      } catch (err) {
        if (err.name === 'AbortError' || err.isCancelled) return;
        console.warn('[HotelDetails] Could not load promotional banners:', err.message);
        setHotelBanners([]);
      }
    }
    fetchHotelBanners();
  }, [hotelId]);

  const fetchHotelFood = async (signal) => {
    if (!hotelId) return;
    try {
      setHotelFoodLoading(true);
      setHotelFoodError(null);
      const res = await mobileApi.getHotelFoodItems(hotelId, { includeUnavailable: 'true' }, { signal });
      if (signal?.aborted) return;
      if (res && res.success) {
        const items = Array.isArray(res.data) ? res.data : (Array.isArray(res.foods) ? res.foods : []);
        // Defensive hotel-id check in addition to backend filtering
        const matched = items.filter((item) => {
          const itemHotelId = item.hotel_id || item.hotel?.id || item.hotel?._id || item.hotel;
          return !itemHotelId || String(itemHotelId) === String(hotelId);
        });
        setHotelFoodItems(matched);
      } else {
        throw new Error(res?.message || 'Invalid response from hotel food API');
      }
    } catch (err) {
      if (err.name === 'AbortError' || err.isCancelled || signal?.aborted) return;
      const detailedMsg = err.status ? `HTTP ${err.status}: ${err.message}` : (err.message || 'Failed to load hotel food menu.');
      console.warn(`[HotelDetails] Could not load hotel food menu (${detailedMsg})`);
      setHotelFoodError(detailedMsg);
    } finally {
      if (!signal?.aborted) {
        setHotelFoodLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchHotelFood(controller.signal);
    return () => controller.abort();
  }, [hotelId]);

  const filteredHotelFood = useMemo(() => {
    if (selectedFoodCategory === 'All') return hotelFoodItems;
    const cat = selectedFoodCategory.toLowerCase();
    return hotelFoodItems.filter((item) => {
      const itemCat = (item.category || '').toLowerCase();
      const itemCuisine = (item.cuisine || '').toLowerCase();
      return itemCat === cat || itemCuisine === cat || itemCat.includes(cat) || itemCuisine.includes(cat);
    });
  }, [hotelFoodItems, selectedFoodCategory]);

  const displayedHotelFood = useMemo(() => {
    if (showAllHotelFood || selectedFoodCategory !== 'All') {
      return filteredHotelFood;
    }
    return filteredHotelFood.slice(0, 6);
  }, [filteredHotelFood, showAllHotelFood, selectedFoodCategory]);

  const allDisplayedSoldOut = useMemo(
    () => displayedHotelFood.length > 0 && displayedHotelFood.every((item) => item.isAvailable === false),
    [displayedHotelFood]
  );

  // Ensure a room is selected once hotel data is loaded
  useEffect(() => {
    if (!selectedRoom && fullHotel?.rooms?.length > 0) {
      setSelectedRoom(fullHotel.rooms[0]);
    }
  }, [fullHotel]);

  // Resolve display banners
  const displayBanners = useMemo(() => {
    if (hotelBanners && hotelBanners.length > 0) {
      return hotelBanners;
    }
    const cover = fullHotel?.coverImage || fullHotel?.cover_image || (fullHotel?.images && fullHotel?.images[0]);
    if (cover) {
      return [{
        id: `cover-${hotelId}`,
        hotel_id: hotelId,
        title: fullHotel?.name || 'Exclusive Stay',
        image_url: cover,
        cover_image: cover,
        sort_order: 0,
        is_active: true,
        fallback: true
      }];
    }
    return [];
  }, [hotelBanners, fullHotel, hotelId]);

  if (!hotelId) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <Ionicons name="business-outline" size={52} color="#007A8C" style={{ marginBottom: 16 }} />
        <Text style={[styles.errorTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
          Hotel Not Found
        </Text>
        <Text style={styles.errorSubtitle}>
          The requested hotel was not specified or has an invalid identifier.
        </Text>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.primaryButtonText}>Back to Stays</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (fetchError && !fullHotel) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <Ionicons name="alert-circle-outline" size={52} color="#D9531E" style={{ marginBottom: 16 }} />
        <Text style={[styles.errorTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
          Unable to Load Hotel
        </Text>
        <Text style={styles.errorSubtitle}>
          {fetchError}
        </Text>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.primaryButtonText}>Back to Stays</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (loading && !fullHotel) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: 'center', alignItems: 'center', backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <ActivityIndicator size="large" color="#007A8C" />
        <Text style={{ marginTop: 16, color: '#64748B', fontWeight: '600' }}>Loading Hotel Details...</Text>
      </SafeAreaView>
    );
  }

  const roomPricePerNight = selectedRoom?.price || selectedRoom?.price_per_night || fullHotel?.pricePerNight || fullHotel?.starting_price || 0;
  
  const handleProceedToBooking = () => {
    navigation.navigate('BookingReview', {
      hotel: fullHotel,
      selectedRoom: selectedRoom || (fullHotel?.rooms && fullHotel.rooms[0]),
      checkInDate: bookingDates.formattedCheckIn,
      checkOutDate: bookingDates.formattedCheckOut,
      isoCheckIn: bookingDates.isoCheckIn,
      isoCheckOut: bookingDates.isoCheckOut,
      nightsCount: bookingDates.nightsCount,
      guestsCount: bookingDates.guestsCount,
      roomsCount: bookingDates.roomsCount,
      totalPrice: roomPricePerNight * bookingDates.nightsCount,
      bookingDates,
    });
  };

  const displayRooms = fullHotel?.rooms || [];
  const hotelAmenities = Array.isArray(fullHotel?.amenities) ? fullHotel.amenities : [];
  const hasPickup = Boolean(fullHotel?.pickup_service_enabled || fullHotel?.pickup_vehicles?.length > 0 || fullHotel?.free_pickup);
  const reviewsList = Array.isArray(fullHotel?.reviews) ? fullHotel.reviews : [];

  const handleBannerPress = () => {
    if (mainScrollViewRef.current && roomsSectionY.current > 0) {
      mainScrollViewRef.current.scrollTo({
        y: roomsSectionY.current - 20,
        animated: true,
      });
    }
  };

  const handleTabPress = (tab) => {
    setActiveTab(tab);
    if (!mainScrollViewRef.current) return;
    if (tab === 'Overview') {
      mainScrollViewRef.current.scrollTo({ y: 0, animated: true });
    } else if (tab === 'Rooms' && roomsSectionY.current > 0) {
      mainScrollViewRef.current.scrollTo({ y: roomsSectionY.current - 20, animated: true });
    } else if (tab === 'Food' && foodSectionY.current > 0) {
      mainScrollViewRef.current.scrollTo({ y: foodSectionY.current - 20, animated: true });
    } else if (tab === 'Amenities' && amenitiesSectionY.current > 0) {
      mainScrollViewRef.current.scrollTo({ y: amenitiesSectionY.current - 20, animated: true });
    } else if (tab === 'Reviews' && reviewsSectionY.current > 0) {
      mainScrollViewRef.current.scrollTo({ y: reviewsSectionY.current - 20, animated: true });
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Top Header Navigation Bar */}
      <View style={[styles.topHeaderBar, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#EDF2F7' }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.headerIconButton, { backgroundColor: isDark ? '#334155' : '#FFFFFF', borderColor: isDark ? '#475569' : '#E2E8F0' }]}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={20} color={isDark ? '#F8FAFC' : '#0C2340'} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]} numberOfLines={1}>
          {fullHotel?.name || 'Hotel Details'}
        </Text>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {cartCount > 0 ? (
            <TouchableOpacity
              style={[styles.headerIconButton, { backgroundColor: isDark ? '#334155' : '#FFFFFF', borderColor: isDark ? '#475569' : '#E2E8F0' }]}
              onPress={() => setCartVisible(true)}
              activeOpacity={0.8}
              accessibilityLabel="Open food cart"
            >
              <Ionicons name="cart-outline" size={20} color={isDark ? '#F8FAFC' : '#0C2340'} />
              <View style={styles.headerCartBadge}>
                <Text style={styles.headerCartBadgeText}>{cartCount}</Text>
              </View>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity 
            style={[styles.headerIconButton, { backgroundColor: isDark ? '#334155' : '#FFFFFF', borderColor: isDark ? '#475569' : '#E2E8F0' }]} 
            onPress={() => setIsFavorite(!isFavorite)}
            activeOpacity={0.8}
          >
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={20}
              color={isFavorite ? '#E11D48' : (isDark ? '#F8FAFC' : '#0C2340')}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.headerIconButton, { backgroundColor: isDark ? '#334155' : '#FFFFFF', borderColor: isDark ? '#475569' : '#E2E8F0' }]}
            activeOpacity={0.8}
          >
            <Ionicons name="share-social-outline" size={19} color={isDark ? '#F8FAFC' : '#0C2340'} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView 
        ref={mainScrollViewRef}
        showsVerticalScrollIndicator={false} 
        contentContainerStyle={styles.scrollContent}
      >
        {/* Dynamic Promotional Banner Carousel */}
        <HotelBannerCarousel
          banners={displayBanners}
          onBannerPress={handleBannerPress}
        />

        <View style={styles.contentContainer}>
          {/* Hotel Name, Category & Location */}
          <View style={styles.titleRow}>
            <Text style={[styles.hotelTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              {fullHotel?.name || 'Hotel'}
            </Text>
            {fullHotel?.star_category ? (
              <View style={styles.starBadge}>
                <Text style={styles.starBadgeText}>{fullHotel.star_category} Star</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.locationRow}>
            <Ionicons name="location-sharp" size={15} color="#007A8C" style={{ marginRight: 5, marginTop: 1 }} />
            <Text style={[styles.locationText, { color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
              {fullHotel?.address ? `${fullHotel.address}, ` : ''}{fullHotel?.city || 'Location'}{fullHotel?.state ? `, ${fullHotel.state}` : ''}
            </Text>
          </View>

          <View style={styles.ratingRow}>
            <Ionicons name="star" size={15} color="#F59E0B" style={{ marginRight: 5 }} />
            <Text style={[styles.ratingNumber, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              {fullHotel?.rating || '4.8'}
            </Text>
            <Text style={styles.reviewsCountText}>
              ({fullHotel?.reviews_count || fullHotel?.reviewsCount || '128'} verified reviews)
            </Text>
          </View>

          {/* Section Navigation Tabs */}
          <View style={[styles.tabsRow, { borderBottomColor: isDark ? '#334155' : '#EDF2F7' }]}>
            {['Overview', 'Rooms', 'Food', 'Amenities', 'Reviews'].map((tab) => {
              const isActive = activeTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  style={[styles.tabButton, isActive && styles.tabButtonActive]}
                  onPress={() => handleTabPress(tab)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.tabButtonText, isActive ? styles.tabTextActive : { color: isDark ? '#94A3B8' : '#64748B' }]}>
                    {tab}
                  </Text>
                  {isActive && <View style={styles.tabIndicator} />}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Key Amenities Grid Section */}
          <View onLayout={(e) => { amenitiesSectionY.current = e.nativeEvent.layout.y; }} style={styles.sectionBlock}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Property Amenities
              </Text>
              <Text style={[styles.sectionSubtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                Verified facilities provided by this stay
              </Text>
            </View>

            {hotelAmenities.length > 0 ? (
              <View style={styles.amenitiesGrid}>
                {hotelAmenities.map((amenity, idx) => {
                  const iconName = getAmenityIcon(amenity);
                  return (
                    <View
                      key={idx}
                      style={[styles.amenityCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}
                    >
                      <View style={styles.amenityIconContainer}>
                        <Ionicons name={iconName} size={18} color="#007A8C" />
                      </View>
                      <Text
                        style={[styles.amenityLabel, { color: isDark ? '#F8FAFC' : '#0C2340' }]}
                        numberOfLines={2}
                      >
                        {amenity}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : (
              <View style={[styles.emptyAmenityBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Ionicons name="checkmark-circle-outline" size={24} color="#007A8C" style={{ marginBottom: 6 }} />
                <Text style={{ color: '#64748B', fontSize: 13, textAlign: 'center' }}>
                  Standard hospitality amenities included with every confirmed reservation.
                </Text>
              </View>
            )}
          </View>

          {/* Hotel Pickup Service (Only if backend enables pickup) */}
          {hasPickup && (
            <View style={[styles.pickupCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
              <View style={styles.pickupIconContainer}>
                <Ionicons name="car-outline" size={22} color="#007A8C" />
              </View>
              <View style={styles.pickupContent}>
                <View style={styles.pickupHeaderRow}>
                  <Text style={[styles.pickupTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                    Airport & Station Pickup Available
                  </Text>
                  <View style={styles.pickupBadge}>
                    <Text style={styles.pickupBadgeText}>Transfer</Text>
                  </View>
                </View>
                <Text style={[styles.pickupDesc, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  Dedicated airport & rail transfer in sanitized AC vehicles with professional chauffeurs.
                </Text>
              </View>
            </View>
          )}

          {/* About Hotel */}
          <View style={styles.sectionBlock}>
            <View style={styles.aboutHeader}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                About This Stay
              </Text>
              <TouchableOpacity onPress={() => setShowFullDescription(!showFullDescription)}>
                <Text style={styles.showMoreText}>
                  {showFullDescription ? 'Show less' : 'Show more'}
                </Text>
              </TouchableOpacity>
            </View>
            <Text
              style={[styles.aboutText, { color: isDark ? '#CBD5E1' : '#475569' }]}
              numberOfLines={showFullDescription ? undefined : 4}
            >
              {fullHotel?.description || fullHotel?.about || 'A tranquil retreat with modern heritage touches, prime local connectivity, and attentive hospitality tailored for memorable Bengal getaways.'}
            </Text>
          </View>

          {/* Select Room Section */}
          <View
            onLayout={(e) => { roomsSectionY.current = e.nativeEvent.layout.y; }}
            style={styles.sectionBlock}
          >
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Select Room
              </Text>
              <Text style={[styles.sectionSubtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                {displayRooms.length} room {displayRooms.length === 1 ? 'type' : 'types'} available for selected dates
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -20 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 6 }}
            >
              {displayRooms.map((room, idx) => {
                const isSelected = selectedRoom?.id === room.id || selectedRoom?.name === room.name;
                const price = room.price || room.price_per_night || room.pricePerNight || fullHotel?.starting_price || 0;
                const roomImg = (room.photos && room.photos[0]) || room.image || room.cover_image || fullHotel?.cover_image || fullHotel?.coverImage;

                return (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      styles.horizontalRoomCard,
                      { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' },
                      isSelected
                        ? styles.horizontalRoomCardSelected
                        : [styles.horizontalRoomCardUnselected, { borderColor: isDark ? '#334155' : '#EDF2F7' }],
                    ]}
                    onPress={() => setSelectedRoom(room)}
                    activeOpacity={0.88}
                  >
                    <View style={styles.roomImageContainer}>
                      {roomImg ? (
                        <Image source={{ uri: roomImg }} style={styles.horizontalRoomImage} resizeMode="cover" />
                      ) : (
                        <View style={[styles.horizontalRoomImage, styles.roomPlaceholder]}>
                          <Ionicons name="bed-outline" size={28} color="#007A8C" />
                        </View>
                      )}

                      {/* Selection Badge */}
                      {isSelected ? (
                        <View style={styles.selectedBadge}>
                          <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.horizontalRoomDetails}>
                      <Text style={[styles.horizontalRoomName, { color: isDark ? '#F8FAFC' : '#0C2340' }]} numberOfLines={1}>
                        {room.room_name || room.name || 'Deluxe Room'}
                      </Text>
                      <Text style={[styles.horizontalRoomSubInfo, { color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
                        {room.room_type || room.bedType || 'King Bed'} · {room.max_guests ? `Up to ${room.max_guests} guests` : '2 Adults'}
                      </Text>

                      <View style={styles.roomPriceRow}>
                        <Text style={styles.horizontalRoomPrice}>
                          ₹{price.toLocaleString('en-IN')}
                        </Text>
                        <Text style={[styles.horizontalRoomPriceUnit, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                          {' '}/ night
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Hotel Food Menu Section */}
          <View
            onLayout={(e) => { foodSectionY.current = e.nativeEvent.layout.y; }}
            style={styles.sectionBlock}
          >
            <View style={styles.foodSectionHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  Hotel Food Menu
                </Text>
                <Text style={[styles.sectionSubtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  Freshly prepared dishes at {fullHotel?.name || 'this hotel'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.viewAllRow}
                onPress={() => {
                  setSelectedFoodCategory('All');
                  setShowAllHotelFood(true);
                }}
              >
                <Text style={styles.viewAllText}>View all</Text>
                <Ionicons name="chevron-forward" size={14} color="#007A8C" style={{ marginLeft: 2 }} />
              </TouchableOpacity>
            </View>

            {/* Food Category Filters */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.foodCategoriesRow}
            >
              {HOTEL_FOOD_CATEGORIES.map((category) => {
                const isActive = selectedFoodCategory === category;
                return (
                  <TouchableOpacity
                    key={category}
                    style={[
                      styles.foodCategoryChip,
                      isActive
                        ? styles.foodCategoryChipActive
                        : {
                            backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                            borderColor: isDark ? '#334155' : '#E2E8F0',
                          },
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

            {hotelFoodLoading ? (
              <View style={[styles.foodStateBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <ActivityIndicator color="#007A8C" size="large" />
                <Text style={styles.foodStateText}>Loading hotel food menu...</Text>
              </View>
            ) : hotelFoodError ? (
              <View style={[styles.foodStateBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Ionicons name="alert-circle-outline" size={28} color="#D9531E" />
                <Text style={[styles.foodStateTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  Unable to load food menu
                </Text>
                <Text style={styles.foodStateText}>{hotelFoodError}</Text>
                <TouchableOpacity style={styles.retryFoodButton} onPress={() => fetchHotelFood()}>
                  <Text style={styles.retryFoodButtonText}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : hotelFoodItems.length === 0 ? (
              <View style={[styles.foodStateBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Ionicons name="restaurant-outline" size={28} color="#64748B" />
                <Text style={[styles.foodStateTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  No menu available
                </Text>
                <Text style={styles.foodStateText}>
                  This hotel has not published any dishes yet.
                </Text>
              </View>
            ) : displayedHotelFood.length === 0 ? (
              <View style={[styles.foodStateBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Ionicons name="restaurant-outline" size={26} color="#64748B" />
                <Text style={[styles.foodStateTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  No {selectedFoodCategory} dishes
                </Text>
                <Text style={styles.foodStateText}>
                  Try another category or view the complete menu.
                </Text>
                <TouchableOpacity
                  style={styles.retryFoodButton}
                  onPress={() => {
                    setSelectedFoodCategory('All');
                    setShowAllHotelFood(true);
                  }}
                >
                  <Text style={styles.retryFoodButtonText}>View all dishes</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                {allDisplayedSoldOut ? (
                  <View style={styles.soldOutBanner}>
                    <Ionicons name="time-outline" size={16} color="#B91C1C" style={{ marginRight: 6 }} />
                    <Text style={styles.soldOutBannerText}>
                      All items in this menu are currently sold out.
                    </Text>
                  </View>
                ) : null}

                {displayedHotelFood.map((foodItem) => (
                  <FoodCard
                    key={String(foodItem._id || foodItem.id)}
                    item={foodItem}
                    fullWidth
                    showDescription
                    hideHotelName
                    onPress={(item) => {
                      setSelectedFood(item);
                      setFoodModalVisible(true);
                    }}
                    onAddToCart={addToCart}
                    onUpdateQuantity={updateCartQuantity}
                    cartQuantity={getCartQuantity(foodItem)}
                  />
                ))}
              </View>
            )}
          </View>

          {/* Guest Reviews Section */}
          <View
            onLayout={(e) => { reviewsSectionY.current = e.nativeEvent.layout.y; }}
            style={styles.sectionBlock}
          >
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Guest Reviews
              </Text>
              <Text style={[styles.sectionSubtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                Real feedback from verified guests
              </Text>
            </View>

            {reviewsList.length > 0 ? (
              reviewsList.map((rev, i) => (
                <View
                  key={i}
                  style={[styles.reviewCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}
                >
                  <View style={styles.reviewHeaderRow}>
                    <View style={styles.reviewUserCol}>
                      <Text style={[styles.reviewerName, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                        {rev.user_name || rev.name || 'Verified Traveler'}
                      </Text>
                      <Text style={styles.reviewDate}>
                        {rev.date || 'Recent stay'}
                      </Text>
                    </View>
                    <View style={styles.reviewRatingPill}>
                      <Ionicons name="star" size={12} color="#F59E0B" style={{ marginRight: 3 }} />
                      <Text style={styles.reviewRatingText}>{rev.rating || '5.0'}</Text>
                    </View>
                  </View>
                  <Text style={[styles.reviewComment, { color: isDark ? '#CBD5E1' : '#475569' }]}>
                    {rev.comment || rev.text || 'Excellent hospitality and scenic surroundings.'}
                  </Text>
                </View>
              ))
            ) : (
              <View style={[styles.emptyReviewBox, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
                <Ionicons name="chatbox-ellipses-outline" size={26} color="#007A8C" style={{ marginBottom: 6 }} />
                <Text style={{ color: isDark ? '#94A3B8' : '#64748B', fontSize: 13, textAlign: 'center' }}>
                  Rated {fullHotel?.rating || '4.8'}/5 across {fullHotel?.reviews_count || '128'} verified stays.
                </Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Fixed Bottom Booking Bar */}
      <View style={[styles.bottomBar, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderTopColor: isDark ? '#334155' : '#EDF2F7' }]}>
        <View style={styles.bottomPriceCol}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <Text style={[styles.totalPrice, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              ₹{roomPricePerNight.toLocaleString('en-IN')}
            </Text>
            <Text style={[styles.roomPriceUnit, { color: isDark ? '#94A3B8' : '#64748B' }]}>
              {' '}/ night
            </Text>
          </View>
          <Text style={[styles.totalLabel, { color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
            Total: ₹{(roomPricePerNight * bookingDates.nightsCount).toLocaleString('en-IN')} ({bookingDates.nightsCount} {bookingDates.nightsCount === 1 ? 'night' : 'nights'}, incl. taxes)
          </Text>
        </View>

        <TouchableOpacity
          style={styles.bookButton}
          activeOpacity={0.88}
          onPress={handleProceedToBooking}
        >
          <Text style={styles.bookButtonText}>Select Room</Text>
          <Ionicons name="arrow-forward" size={16} color="#FFFFFF" style={{ marginLeft: 6 }} />
        </TouchableOpacity>
      </View>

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
            <TouchableOpacity onPress={() => setCartVisible(false)}>
              <Ionicons name="close" size={24} color={isDark ? '#F8FAFC' : '#0C2340'} />
            </TouchableOpacity>
          </View>

          {cart.length === 0 ? (
            <View style={styles.cartEmptyContainer}>
              <Ionicons name="cart-outline" size={48} color="#94A3B8" />
              <Text style={[styles.cartEmptyTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Your cart is empty
              </Text>
            </View>
          ) : (
            <>
              <ScrollView contentContainerStyle={styles.cartListContent}>
                {cart.map(({ item, quantity }) => {
                  const id = getFoodId(item);
                  const hotelName = item.hotel?.name || item.hotelName || fullHotel?.name || 'Partner Hotel';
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
                        <TouchableOpacity style={styles.cartStepperBtn} onPress={() => updateCartQuantity(item, -1)}>
                          <Ionicons name="remove" size={15} color="#FFFFFF" />
                        </TouchableOpacity>
                        <Text style={styles.cartStepperQty}>{quantity}</Text>
                        <TouchableOpacity style={styles.cartStepperBtn} onPress={() => addToCart(item)}>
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
  scrollContent: {
    paddingBottom: 120, // Clear the fixed bottom booking bar
  },
  topHeaderBar: {
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 12,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    zIndex: 10,
  },
  headerTitle: {
    flex: 1,
    marginHorizontal: 12,
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'serif',
    textAlign: 'center',
  },
  headerIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: 4,
  },
  hotelTitle: {
    flex: 1,
    fontSize: 24,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.4,
    lineHeight: 30,
    marginRight: 8,
  },
  starBadge: {
    backgroundColor: '#E6F4F6',
    borderWidth: 1,
    borderColor: '#CCEBEF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    marginTop: 2,
  },
  starBadgeText: {
    color: '#007A8C',
    fontSize: 11,
    fontWeight: '700',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  locationText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  ratingNumber: {
    fontSize: 14,
    fontWeight: '800',
    marginRight: 4,
  },
  reviewsCountText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  // Section Navigation Tabs
  tabsRow: {
    flexDirection: 'row',
    marginTop: 18,
    borderBottomWidth: 1,
  },
  tabButton: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    position: 'relative',
  },
  tabButtonActive: {},
  tabButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  tabTextActive: {
    color: '#007A8C',
    fontWeight: '700',
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 10,
    right: 10,
    height: 3,
    backgroundColor: '#007A8C',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  // Section Blocks
  sectionBlock: {
    marginTop: 24,
  },
  sectionHeader: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.3,
  },
  sectionSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  // Amenities Grid
  amenitiesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  amenityCard: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  amenityIconContainer: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E6F4F6',
    borderWidth: 1,
    borderColor: '#CCEBEF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  amenityLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  emptyAmenityBox: {
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  // Pickup Card
  pickupCard: {
    flexDirection: 'row',
    borderRadius: 16,
    padding: 14,
    marginTop: 20,
    borderWidth: 1,
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    alignItems: 'center',
  },
  pickupIconContainer: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E6F4F6',
    borderWidth: 1,
    borderColor: '#CCEBEF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  pickupContent: {
    flex: 1,
  },
  pickupHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  pickupTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    flex: 1,
    marginRight: 6,
  },
  pickupBadge: {
    backgroundColor: '#E6F4F6',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pickupBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#007A8C',
  },
  pickupDesc: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  // About Section
  aboutHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  showMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#007A8C',
  },
  aboutText: {
    fontSize: 13.5,
    lineHeight: 21,
  },
  // Horizontal Room Cards
  horizontalRoomCard: {
    width: 175,
    borderRadius: 16,
    marginRight: 14,
    overflow: 'hidden',
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  horizontalRoomCardSelected: {
    borderColor: '#007A8C',
    borderWidth: 2,
  },
  horizontalRoomCardUnselected: {
    borderWidth: 1,
  },
  roomImageContainer: {
    width: '100%',
    height: 112,
    position: 'relative',
  },
  horizontalRoomImage: {
    width: '100%',
    height: '100%',
  },
  roomPlaceholder: {
    backgroundColor: '#E6F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#007A8C',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  horizontalRoomDetails: {
    padding: 12,
  },
  horizontalRoomName: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 3,
  },
  horizontalRoomSubInfo: {
    fontSize: 11,
    marginBottom: 6,
  },
  roomPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  horizontalRoomPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: '#007A8C',
  },
  horizontalRoomPriceUnit: {
    fontSize: 11,
    fontWeight: '500',
  },
  // Reviews List
  reviewCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    marginBottom: 10,
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  reviewHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  reviewUserCol: {
    flex: 1,
  },
  reviewerName: {
    fontSize: 13,
    fontWeight: '700',
  },
  reviewDate: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  reviewRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  reviewRatingText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#92400E',
  },
  reviewComment: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  emptyReviewBox: {
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  // Fixed Bottom Bar
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: Platform.OS === 'ios' ? 34 : 18,
    borderTopWidth: 1,
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 6,
  },
  bottomPriceCol: {
    flex: 1,
    marginRight: 14,
  },
  totalPrice: {
    fontSize: 22,
    fontWeight: '800',
  },
  roomPriceUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  totalLabel: {
    fontSize: 11.5,
    marginTop: 2,
  },
  bookButton: {
    backgroundColor: '#007A8C',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 22,
    borderRadius: 14,
    shadowColor: '#007A8C',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  bookButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.2,
  },
  // Error States
  errorTitle: {
    fontSize: 20,
    fontWeight: '800',
    fontFamily: 'serif',
    textAlign: 'center',
    marginBottom: 8,
  },
  errorSubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  primaryButton: {
    backgroundColor: '#007A8C',
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
    shadowColor: '#007A8C',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  headerCartBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#D9531E',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  headerCartBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  foodSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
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
  foodCategoriesRow: {
    paddingBottom: 14,
    gap: 8,
  },
  foodCategoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  foodCategoryChipActive: {
    backgroundColor: '#007A8C',
    borderColor: '#007A8C',
  },
  foodCategoryChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  foodStateBox: {
    padding: 24,
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
  },
  foodStateTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 4,
  },
  foodStateText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 2,
  },
  retryFoodButton: {
    marginTop: 12,
    backgroundColor: '#007A8C',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryFoodButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  soldOutBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  soldOutBannerText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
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
    fontSize: 17,
    fontWeight: '700',
    marginTop: 12,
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
