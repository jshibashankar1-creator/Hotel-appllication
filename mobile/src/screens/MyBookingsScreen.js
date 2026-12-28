import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  StatusBar,
  Image,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';
import { BengalCornerFlourish } from '../components/BengalMotifs';

export default function MyBookingsScreen({ navigation }) {
  const { isDark } = useTheme();
  const [activeTab, setActiveTab] = useState('upcoming'); // 'upcoming' | 'completed' | 'cancelled'
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetchLiveBookings = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const res = await mobileApi.getMyBookings();
      if (res && res.bookings && Array.isArray(res.bookings)) {
        setBookings(res.bookings);
      } else {
        setBookings([]);
      }
    } catch (err) {
      console.log('[BOOKINGS] Fetch error:', err.message);
      setError('Unable to load bookings. Please check your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveBookings();
    const unsubscribe = navigation.addListener('focus', () => {
      fetchLiveBookings();
    });
    return unsubscribe;
  }, [navigation, fetchLiveBookings]);

  const onRefresh = () => {
    fetchLiveBookings(true);
  };

  const filtered = bookings.filter(b => {
    if (activeTab === 'upcoming') {
      return b.booking_status === 'confirmed' || b.booking_status === 'checked_in';
    }
    if (activeTab === 'completed') {
      return b.booking_status === 'checked_out';
    }
    if (activeTab === 'cancelled') {
      return b.booking_status === 'cancelled';
    }
    return true;
  });

  const handleViewDetails = (booking) => {
    navigation.navigate('BookingDetails', { booking, bookingId: booking.id });
  };

  const handleCancelPress = (booking) => {
    navigation.navigate('Cancellation', { booking });
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr.includes('T') ? dateStr : dateStr + 'T12:00:00');
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${d.getDate()} ${monthNames[d.getMonth()]} ${d.getFullYear()}`;
    } catch (e) {
      return dateStr;
    }
  };

  const renderStatusBadge = (status) => {
    let badgeStyle = styles.badgeUpcoming;
    let textStyle = styles.badgeTextUpcoming;
    let label = 'CONFIRMED';

    if (status === 'confirmed') {
      badgeStyle = styles.badgeUpcoming;
      textStyle = styles.badgeTextUpcoming;
      label = 'UPCOMING';
    } else if (status === 'checked_in') {
      badgeStyle = styles.badgeUpcoming;
      textStyle = styles.badgeTextUpcoming;
      label = 'CHECKED IN';
    } else if (status === 'checked_out') {
      badgeStyle = styles.badgeCompleted;
      textStyle = styles.badgeTextCompleted;
      label = 'COMPLETED';
    } else if (status === 'cancelled') {
      badgeStyle = styles.badgeCancelled;
      textStyle = styles.badgeTextCancelled;
      label = 'CANCELLED';
    }

    return (
      <View style={[styles.statusBadge, badgeStyle]}>
        <Text style={[styles.statusText, textStyle]}>{label}</Text>
      </View>
    );
  };

  const renderBookingCard = ({ item }) => {
    const hotelImage =
      item.hotel_image ||
      item.cover_image ||
      item.coverImage ||
      (item.hotel && (item.hotel.cover_image || item.hotel.coverImage)) ||
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=80';

    const locationText =
      item.location ||
      item.city ||
      (item.hotel && item.hotel.city ? `${item.hotel.city}, West Bengal` : 'West Bengal');

    const totalAmount = item.total_amount ? Number(item.total_amount).toLocaleString('en-IN') : '0';
    const isUpcoming = item.booking_status === 'confirmed';

    return (
      <TouchableOpacity
        activeOpacity={0.92}
        style={[styles.bookingCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}
        onPress={() => handleViewDetails(item)}
      >
        {/* Hotel Cover Image */}
        <View style={styles.cardImageWrapper}>
          <Image source={{ uri: hotelImage }} style={styles.cardImage} />
          {/* Status Badge floating on top right of image */}
          <View style={styles.imageBadgeContainer}>
            {renderStatusBadge(item.booking_status)}
          </View>
        </View>

        {/* Card Body */}
        <View style={styles.cardBody}>
          <View style={styles.titleRow}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.hotelTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]} numberOfLines={1}>
                {item.hotel_name || 'Bengal Heritage Stay'}
              </Text>
              <View style={styles.locationRow}>
                <Ionicons name="location-sharp" size={13} color="#087F8C" />
                <Text style={styles.locationText} numberOfLines={1}> {locationText}</Text>
              </View>
            </View>
            <View style={styles.priceContainer}>
              <Text style={styles.priceLabel}>TOTAL PAID</Text>
              <Text style={styles.priceValue}>₹{totalAmount}</Text>
            </View>
          </View>

          {/* Details Divider */}
          <View style={styles.divider} />

          {/* Info Grid: Check-in, Check-out, Guests */}
          <View style={styles.infoGrid}>
            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>CHECK-IN</Text>
              <Text style={[styles.infoVal, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                {formatDate(item.check_in_date)}
              </Text>
            </View>

            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>CHECK-OUT</Text>
              <Text style={[styles.infoVal, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                {formatDate(item.check_out_date)}
              </Text>
            </View>

            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>GUESTS</Text>
              <Text style={[styles.infoVal, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                {item.guests_count || 2} Adults · {item.rooms_count || 1} Room
              </Text>
            </View>
          </View>

          {/* Reference Code & Action Buttons */}
          <View style={styles.cardFooter}>
            <View style={styles.referenceContainer}>
              <Text style={styles.referenceLabel}>Booking Ref</Text>
              <Text style={[styles.referenceCode, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                {item.booking_code || item.id}
              </Text>
            </View>

            <View style={styles.actionButtonsRow}>
              {isUpcoming && (
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => handleCancelPress(item)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.viewDetailsButton}
                onPress={() => handleViewDetails(item)}
                activeOpacity={0.8}
              >
                <Text style={styles.viewDetailsButtonText}>View Details</Text>
                <Ionicons name="chevron-forward" size={14} color="#087F8C" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmptyState = () => {
    let iconName = 'calendar-outline';
    let title = 'No upcoming stays';
    let subtitle = 'Browse our Bengal stays to plan your next relaxing vacation.';
    let showExplore = true;

    if (activeTab === 'completed') {
      iconName = 'checkmark-circle-outline';
      title = 'No completed stays yet';
      subtitle = 'Your past journeys and memories will be saved right here.';
      showExplore = false;
    } else if (activeTab === 'cancelled') {
      iconName = 'close-circle-outline';
      title = 'No cancelled bookings';
      subtitle = 'You have no cancelled reservations on file.';
      showExplore = false;
    }

    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIconCircle}>
          <Ionicons name={iconName} size={36} color="#087F8C" />
        </View>
        <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
          {title}
        </Text>
        <Text style={styles.emptySubtitle}>{subtitle}</Text>
        {showExplore && (
          <TouchableOpacity
            style={styles.exploreButton}
            activeOpacity={0.88}
            onPress={() => navigation.navigate('Explore')}
          >
            <Ionicons name="compass-outline" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.exploreButtonText}>Explore Stays</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />

      {/* Decorative Corner Flourish */}
      <BengalCornerFlourish size={130} color={isDark ? '#FF8533' : '#FF6A00'} opacity={0.12} />

      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
            My Bookings
          </Text>
          <Text style={styles.headerSubtitle}>
            Manage your stays and reservations
          </Text>

          {/* Segmented Status Tabs */}
          <View style={[styles.segmentedControl, { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' }]}>
            {[
              { key: 'upcoming', label: 'Upcoming' },
              { key: 'completed', label: 'Completed' },
              { key: 'cancelled', label: 'Cancelled' },
            ].map(tab => {
              const isActive = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  activeOpacity={0.85}
                  style={[
                    styles.segmentButton,
                    isActive && styles.segmentButtonActive,
                  ]}
                  onPress={() => setActiveTab(tab.key)}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      isActive ? styles.segmentTextActive : { color: isDark ? '#94A3B8' : '#64748B' },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Content Area */}
        <View style={styles.content}>
          {loading && !refreshing ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator color="#087F8C" size="large" />
              <Text style={styles.loadingText}>Loading your reservations...</Text>
            </View>
          ) : error ? (
            <View style={styles.errorContainer}>
              <Ionicons name="alert-circle-outline" size={44} color="#EF4444" />
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity
                style={styles.retryButton}
                activeOpacity={0.88}
                onPress={() => fetchLiveBookings()}
              >
                <Ionicons name="refresh-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.retryButtonText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={item => String(item.id || item.booking_code || Math.random())}
              contentContainerStyle={styles.listContainer}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#087F8C" />
              }
              renderItem={renderBookingCard}
              ListEmptyComponent={renderEmptyState}
            />
          )}
        </View>
      </SafeAreaView>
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
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
    marginBottom: 16,
  },
  segmentedControl: {
    flexDirection: 'row',
    borderRadius: 24,
    padding: 4,
  },
  segmentButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  segmentButtonActive: {
    backgroundColor: '#FF6A00',
    shadowColor: '#FF6A00',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  content: {
    flex: 1,
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 110, // Clearance above bottom tab navigation
  },
  bookingCard: {
    borderRadius: 20,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#FFE8D6',
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 3,
    overflow: 'hidden',
  },
  cardImageWrapper: {
    width: '100%',
    height: 130,
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },
  cardImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  imageBadgeContainer: {
    position: 'absolute',
    top: 10,
    right: 10,
  },
  statusBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
  },
  badgeUpcoming: {
    backgroundColor: '#FFF3EB',
  },
  badgeTextUpcoming: {
    color: '#FF6A00',
  },
  badgeCompleted: {
    backgroundColor: '#ECFDF5',
  },
  badgeTextCompleted: {
    color: '#10B981',
  },
  badgeCancelled: {
    backgroundColor: '#FEF2F2',
  },
  badgeTextCancelled: {
    color: '#EF4444',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  cardBody: {
    padding: 16,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  hotelTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
    letterSpacing: -0.2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  locationText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  priceContainer: {
    alignItems: 'flex-end',
  },
  priceLabel: {
    fontSize: 9,
    color: '#94A3B8',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  priceValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FF6A00',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#FFE8D6',
    marginVertical: 12,
  },
  infoGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  infoCol: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '600',
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  infoVal: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#FFE8D6',
  },
  referenceContainer: {
    flex: 1,
  },
  referenceLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '500',
  },
  referenceCode: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cancelButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginRight: 10,
  },
  cancelButtonText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  viewDetailsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  viewDetailsButtonText: {
    fontSize: 12,
    color: '#FF6A00',
    fontWeight: '700',
    marginRight: 2,
  },
  emptyContainer: {
    paddingTop: 60,
    paddingHorizontal: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFF3EB',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'serif',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  exploreButton: {
    backgroundColor: '#FF6A00',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 14,
    shadowColor: '#FF6A00',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  exploreButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  loadingContainer: {
    paddingTop: 80,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    color: '#64748B',
  },
  errorContainer: {
    paddingTop: 60,
    paddingHorizontal: 32,
    alignItems: 'center',
  },
  errorText: {
    fontSize: 14,
    color: '#EF4444',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 18,
  },
  retryButton: {
    backgroundColor: '#FF6A00',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
