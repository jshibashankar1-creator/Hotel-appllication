import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HotelCard from '../components/HotelCard';
import DatePickerModal from '../components/DatePickerModal';
import { BengalLotusMotif, BengalCornerFlourish } from '../components/BengalMotifs';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';

const DEFAULT_RECENT_SEARCHES = [
  {
    id: 'recent-1',
    area: 'Riverside area',
    destination: 'Kolkata, West Bengal',
    subtitle: '12–14 Nov · 2 adults · 1 room',
    guests: 2,
    rooms: 1,
  },
  {
    id: 'recent-2',
    area: 'Heritage quarter',
    destination: 'New Digha, West Bengal',
    subtitle: 'Within destination area',
    guests: 2,
    rooms: 1,
  },
];

export default function SearchScreen({ route, navigation }) {
  const { theme, isDark } = useTheme();

  // Read initial route params from navigation
  const paramCity = route.params?.city || '';
  const paramDestination = route.params?.destination || (paramCity ? `${paramCity}, West Bengal` : 'Kolkata, West Bengal');
  const paramArea = route.params?.area || 'All local areas';
  const paramCheckIn = route.params?.checkIn || '';
  const paramCheckOut = route.params?.checkOut || '';
  const paramGuests = route.params?.guests || 2;
  const paramRooms = route.params?.rooms || 1;

  const today = new Date();
  const defaultIn = paramCheckIn ? new Date(paramCheckIn + 'T12:00:00') : new Date(today.getTime() + 86400000);
  const defaultOut = paramCheckOut ? new Date(paramCheckOut + 'T12:00:00') : new Date(today.getTime() + 86400000 * 3);

  // Form State matching Screenshot 2
  const [destination, setDestination] = useState(paramDestination);
  const [area, setArea] = useState(paramArea);
  const [checkIn, setCheckIn] = useState(defaultIn);
  const [checkOut, setCheckOut] = useState(defaultOut);
  const [guests, setGuests] = useState(paramGuests);
  const [rooms, setRooms] = useState(paramRooms);
  const [recentSearches, setRecentSearches] = useState(DEFAULT_RECENT_SEARCHES);

  // View state: 'form' | 'results'
  const [showResults, setShowResults] = useState(false);
  const [isDatePickerVisible, setDatePickerVisible] = useState(false);

  // Results State
  const [hotels, setHotels] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [activeSort, setActiveSort] = useState('price_low');

  const calculateNights = () => {
    if (!checkIn || !checkOut) return 2;
    const diff = checkOut.getTime() - checkIn.getTime();
    const n = Math.ceil(diff / (1000 * 60 * 60 * 24));
    return n > 0 ? n : 1;
  };

  const formatDateDisplay = (d) => {
    if (!d) return '';
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d.getDate()} ${monthNames[d.getMonth()]} ${d.getFullYear()}`;
  };

  const fetchHotels = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params = {};
      const cityName = destination.split(',')[0].trim();
      if (cityName && !cityName.toLowerCase().includes('all')) {
        params.city = cityName;
      }

      console.log('[SEARCH] Fetching hotels with params:', JSON.stringify(params));
      const res = await mobileApi.searchHotels(params);

      let combined = [];
      if (res && res.hotels && res.hotels.length > 0) {
        combined = res.hotels.map(h => ({
          ...h,
          coverImage: h.cover_image,
          pricePerNight: h.starting_price || h.price_per_night || 2400,
          currency: '₹',
          rating: h.rating || 4.8,
          reviewsCount: h.reviews_count || 128,
        }));
      }

      // Sort
      if (activeSort === 'price_low') {
        combined.sort((a, b) => (a.pricePerNight || 0) - (b.pricePerNight || 0));
      } else if (activeSort === 'price_high') {
        combined.sort((a, b) => (b.pricePerNight || 0) - (a.pricePerNight || 0));
      } else if (activeSort === 'rating') {
        combined.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      }

      setHotels(combined);
    } catch (err) {
      if (err.name === 'AbortError' || err.isCancelled) {
        return;
      }
      console.warn('[SEARCH] API Error:', err.message);
      setError('Failed to load hotels. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [destination, activeSort]);

  // If navigated with route params, trigger search once
  useEffect(() => {
    if (paramCity) {
      setDestination(`${paramCity}, West Bengal`);
      fetchHotels();
    }
  }, [paramCity, fetchHotels]);

  const handleSearchPress = () => {
    setShowResults(true);
    fetchHotels();
  };

  const handleRecentSearchPress = (item) => {
    if (item.destination) setDestination(item.destination);
    if (item.area) setArea(item.area);
    if (item.guests) setGuests(item.guests);
    if (item.rooms) setRooms(item.rooms);
    setShowResults(true);
    fetchHotels();
  };

  const handleClearRecent = () => {
    setRecentSearches([]);
  };

  const toggleFavorite = (hotelId) => {
    setFavorites(prev =>
      prev.includes(hotelId) ? prev.filter(id => id !== hotelId) : [...prev, hotelId]
    );
  };

  const handleSelectHotel = (hotel) => {
    const hotelId = hotel?.id || hotel?._id;
    if (!hotelId) return;
    navigation.navigate('HotelDetails', { id: hotelId, hotel });
  };

  const handleDatesConfirmed = (data) => {
    setCheckIn(data.checkInDate);
    setCheckOut(data.checkOutDate);
    if (data.guestsCount) setGuests(data.guestsCount);
    if (data.roomsCount) setRooms(data.roomsCount);
  };

  const nightsCount = calculateNights();

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />

      {/* Decorative Corner Flourish */}
      <BengalCornerFlourish size={130} color={isDark ? '#38BDF8' : '#007A8C'} opacity={0.12} />

      <SafeAreaView style={styles.safeArea}>
        {/* Top Header Row matching Screenshot 2 */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => {
              if (showResults) {
                setShowResults(false);
              } else {
                navigation.goBack();
              }
            }}
          >
            <Ionicons name="chevron-back" size={26} color={isDark ? '#F8FAFC' : '#0C2340'} />
          </TouchableOpacity>

          <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
            Find your stay
          </Text>

          <View style={styles.headerRightMotif}>
            <BengalLotusMotif size={28} color="#007A8C" />
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Eyebrow & Hero Title */}
          <View style={styles.heroSection}>
            <Text style={styles.eyebrowText}>B E N G A L   S T A Y</Text>
            <Text style={[styles.displayHeading, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              A stay that feels{'\n'}just right.
            </Text>
            <Text style={styles.supportingText}>
              Discover comfortable stays around you.
            </Text>
          </View>

          {/* Large Form Card matching Screenshot 2 */}
          <View style={[styles.formCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}>
            {/* Destination Field */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Destination</Text>
              <TouchableOpacity
                style={[styles.inputBox, { backgroundColor: isDark ? '#0F172A' : '#FFFFFF' }]}
                activeOpacity={0.8}
                onPress={() => {
                  // Cycle destination for smooth mobile selection
                  setDestination(prev =>
                    prev.includes('Kolkata')
                      ? 'New Digha, West Bengal'
                      : prev.includes('New Digha')
                      ? 'Old Digha, West Bengal'
                      : 'Kolkata, West Bengal'
                  );
                }}
              >
                <Ionicons name="location-sharp" size={18} color="#007A8C" style={{ marginRight: 10 }} />
                <Text style={[styles.inputText, { color: isDark ? '#F8FAFC' : '#0C2340' }]} numberOfLines={1}>
                  {destination}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Area Field */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Area</Text>
              <TouchableOpacity
                style={[styles.inputBox, { backgroundColor: isDark ? '#0F172A' : '#FFFFFF' }]}
                activeOpacity={0.8}
                onPress={() => {
                  setArea(prev => prev === 'All local areas' ? 'Riverside area' : prev === 'Riverside area' ? 'Heritage quarter' : 'All local areas');
                }}
              >
                <Ionicons name="map-outline" size={18} color="#007A8C" style={{ marginRight: 10 }} />
                <Text style={[styles.inputText, { color: isDark ? '#F8FAFC' : '#0C2340', flex: 1 }]}>
                  {area}
                </Text>
                <Ionicons name="chevron-forward" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Check-in & Check-out Row */}
            <View style={styles.datesRow}>
              {/* Check-in */}
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.fieldLabel}>Check-in</Text>
                <TouchableOpacity
                  style={[styles.inputBox, { backgroundColor: isDark ? '#0F172A' : '#FFFFFF' }]}
                  activeOpacity={0.8}
                  onPress={() => setDatePickerVisible(true)}
                >
                  <Ionicons name="calendar-outline" size={17} color="#007A8C" style={{ marginRight: 8 }} />
                  <Text style={[styles.inputText, { color: isDark ? '#F8FAFC' : '#0C2340', fontSize: 13 }]}>
                    {formatDateDisplay(checkIn)}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Check-out */}
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={styles.fieldLabel}>Check-out</Text>
                <TouchableOpacity
                  style={[styles.inputBox, { backgroundColor: isDark ? '#0F172A' : '#FFFFFF' }]}
                  activeOpacity={0.8}
                  onPress={() => setDatePickerVisible(true)}
                >
                  <Ionicons name="calendar-outline" size={17} color="#007A8C" style={{ marginRight: 8 }} />
                  <Text style={[styles.inputText, { color: isDark ? '#F8FAFC' : '#0C2340', fontSize: 13 }]}>
                    {formatDateDisplay(checkOut)}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Nights Summary Pill */}
            <View style={styles.nightsPillWrap}>
              <View style={styles.nightsPill}>
                <Ionicons name="moon" size={13} color="#007A8C" style={{ marginRight: 6 }} />
                <Text style={styles.nightsPillText}>{nightsCount} nights</Text>
              </View>
            </View>

            {/* Guests & rooms */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Guests & rooms</Text>
              <TouchableOpacity
                style={[styles.inputBox, { backgroundColor: isDark ? '#0F172A' : '#FFFFFF' }]}
                activeOpacity={0.8}
                onPress={() => setDatePickerVisible(true)}
              >
                <Ionicons name="people-outline" size={18} color="#007A8C" style={{ marginRight: 10 }} />
                <Text style={[styles.inputText, { color: isDark ? '#F8FAFC' : '#0C2340', flex: 1 }]}>
                  {guests} adults · 0 children · {rooms} room
                </Text>
                <Ionicons name="chevron-forward" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Recent Searches Section matching Screenshot 2 */}
          {recentSearches.length > 0 && (
            <View style={styles.recentSection}>
              <View style={styles.recentHeader}>
                <Text style={[styles.recentTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  Recent searches
                </Text>
                <TouchableOpacity onPress={handleClearRecent}>
                  <Text style={styles.clearText}>Clear</Text>
                </TouchableOpacity>
              </View>

              {recentSearches.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.recentItemCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}
                  activeOpacity={0.8}
                  onPress={() => handleRecentSearchPress(item)}
                >
                  <View style={styles.historyIconBadge}>
                    <Ionicons name="time-outline" size={18} color="#007A8C" />
                  </View>
                  <View style={styles.recentItemContent}>
                    <Text style={[styles.recentAreaTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                      {item.area}
                    </Text>
                    <Text style={styles.recentSubText}>
                      {item.subtitle}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Footnote matching Screenshot 2 */}
          <View style={styles.footnoteRow}>
            <Ionicons name="location-sharp" size={14} color="#007A8C" style={{ marginRight: 6 }} />
            <Text style={styles.footnoteText}>
              Stays within your destination and nearby areas.
            </Text>
          </View>

          {/* If Results Are Shown, Display Search Results List */}
          {showResults && (
            <View style={styles.resultsContainer}>
              <View style={styles.resultsDivider} />

              <View style={styles.resultsHeaderRow}>
                <Text style={[styles.resultsTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                  Available Stays ({hotels.length})
                </Text>
              </View>

              {/* Sorting Filter Pills */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortScroll}>
                <TouchableOpacity
                  style={[styles.sortPill, activeSort === 'price_low' && styles.sortPillActive]}
                  onPress={() => setActiveSort('price_low')}
                >
                  <Text style={[styles.sortPillText, activeSort === 'price_low' && styles.sortPillTextActive]}>
                    ↑↓ Price: Low to High
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sortPill, activeSort === 'price_high' && styles.sortPillActive]}
                  onPress={() => setActiveSort('price_high')}
                >
                  <Text style={[styles.sortPillText, activeSort === 'price_high' && styles.sortPillTextActive]}>
                    ↑↓ Price: High to Low
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sortPill, activeSort === 'rating' && styles.sortPillActive]}
                  onPress={() => setActiveSort('rating')}
                >
                  <Text style={[styles.sortPillText, activeSort === 'rating' && styles.sortPillTextActive]}>
                    ⭐ Top Rated
                  </Text>
                </TouchableOpacity>
              </ScrollView>

              {loading && (
                <View style={{ padding: 30, alignItems: 'center' }}>
                  <ActivityIndicator color="#007A8C" size="large" />
                  <Text style={{ marginTop: 10, color: '#64748B' }}>Finding the best stays...</Text>
                </View>
              )}

              {!loading && error && (
                <View style={{ padding: 20, alignItems: 'center' }}>
                  <Text style={{ color: '#EF4444', marginBottom: 10 }}>{error}</Text>
                  <TouchableOpacity style={styles.retryBtn} onPress={fetchHotels}>
                    <Text style={{ color: '#fff', fontWeight: '700' }}>Retry</Text>
                  </TouchableOpacity>
                </View>
              )}

              {!loading && !error && hotels.length === 0 && (
                <View style={{ padding: 30, alignItems: 'center' }}>
                  <Ionicons name="business-outline" size={40} color="#94A3B8" />
                  <Text style={{ color: '#0C2340', fontWeight: '700', fontSize: 16, marginTop: 8 }}>
                    No hotels found
                  </Text>
                  <Text style={{ color: '#64748B', fontSize: 13, marginTop: 4 }}>
                    Try adjusting your dates or destination
                  </Text>
                </View>
              )}

              {!loading && !error && (
                <View style={{ marginTop: 12 }}>
                  {hotels.map((h) => (
                    <HotelCard
                      key={String(h.id || h._id)}
                      hotel={h}
                      nights={nightsCount}
                      onPress={handleSelectHotel}
                      isFavorite={favorites.includes(h.id || h._id)}
                      onToggleFavorite={toggleFavorite}
                    />
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {/* Fixed Prominent Teal "Search Hotels ->" Button at Bottom */}
        <View style={[styles.bottomBar, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
          <TouchableOpacity
            style={styles.searchButtonFixed}
            activeOpacity={0.88}
            onPress={handleSearchPress}
          >
            <Text style={styles.searchButtonFixedText}>Search Hotels</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 8 }} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {/* Date Picker Modal */}
      <DatePickerModal
        visible={isDatePickerVisible}
        onClose={() => setDatePickerVisible(false)}
        initialCheckIn={checkIn}
        initialCheckOut={checkOut}
        initialGuests={guests}
        initialRooms={rooms}
        destinationName={destination}
        onConfirm={handleDatesConfirmed}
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 6 : 10,
    paddingBottom: 10,
  },
  backButton: {
    padding: 6,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: 'serif',
  },
  headerRightMotif: {
    padding: 4,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 110,
  },
  heroSection: {
    marginTop: 8,
    marginBottom: 16,
  },
  eyebrowText: {
    color: '#007A8C',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 6,
  },
  displayHeading: {
    fontSize: 32,
    fontWeight: '800',
    fontFamily: 'serif',
    lineHeight: 38,
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  supportingText: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '400',
  },
  formCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
    marginBottom: 20,
  },
  formGroup: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  inputText: {
    fontSize: 14,
    fontWeight: '600',
  },
  datesRow: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  nightsPillWrap: {
    alignItems: 'center',
    marginBottom: 14,
  },
  nightsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E6F4F6',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  nightsPillText: {
    color: '#007A8C',
    fontSize: 12,
    fontWeight: '700',
  },
  recentSection: {
    marginBottom: 16,
  },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  recentTitle: {
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'serif',
  },
  clearText: {
    color: '#007A8C',
    fontSize: 13,
    fontWeight: '700',
  },
  recentItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    marginBottom: 8,
  },
  historyIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E6F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  recentItemContent: {
    flex: 1,
  },
  recentAreaTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  recentSubText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '400',
  },
  footnoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  footnoteText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '400',
  },
  resultsContainer: {
    marginTop: 10,
  },
  resultsDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginBottom: 16,
  },
  resultsHeaderRow: {
    marginBottom: 12,
  },
  resultsTitle: {
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'serif',
  },
  sortScroll: {
    paddingBottom: 10,
  },
  sortPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sortPillActive: {
    backgroundColor: '#E6F4F6',
    borderColor: '#007A8C',
  },
  sortPillText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  sortPillTextActive: {
    color: '#007A8C',
    fontWeight: '700',
  },
  retryBtn: {
    backgroundColor: '#007A8C',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 8,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 24 : 14,
    borderTopWidth: 1,
    borderTopColor: '#EDF2F7',
  },
  searchButtonFixed: {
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
  searchButtonFixedText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
