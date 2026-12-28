import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  StatusBar,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { useWishlist } from '../context/WishlistContext';
import HotelCard from '../components/HotelCard';

export default function WishlistScreen({ navigation }) {
  const { isDark } = useTheme();
  const { savedHotels, loading, toggleWishlist, refreshWishlist } = useWishlist();

  React.useEffect(() => {
    refreshWishlist();
    const unsubscribe = navigation?.addListener?.('focus', () => {
      refreshWishlist();
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [navigation, refreshWishlist]);

  const toggleFavorite = async (hotelId) => {
    await toggleWishlist(hotelId);
  };

  const handleSelectHotel = (hotel) => {
    const hotelId = hotel?.id || hotel?._id;
    if (!hotelId) {
      console.error('[WISHLIST] Cannot navigate: Missing hotel ID', hotel);
      return;
    }
    navigation.navigate('HotelDetails', { id: hotelId, hotel });
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0F1115' : '#FFFBF8' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={isDark ? '#0F1115' : '#FFFFFF'} />
      
      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDark ? '#181C24' : '#FFFFFF', borderBottomColor: isDark ? '#2A303A' : '#FFE8D6' }]}>
        <Text style={[styles.title, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>Saved Luxury Stays</Text>
        <Text style={[styles.subtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
          {savedHotels.length} {savedHotels.length === 1 ? 'property' : 'properties'} saved for your next trip
        </Text>
      </View>

      {/* List */}
      <View style={[styles.content, { backgroundColor: isDark ? '#0F1115' : '#FFFBF8' }]}>
        {loading && savedHotels.length === 0 ? (
          <View style={styles.emptyContainer}>
            <ActivityIndicator size="large" color="#FF6A00" />
          </View>
        ) : savedHotels.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🤍</Text>
            <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>Your Wishlist is Empty</Text>
            <Text style={[styles.emptyText, { color: isDark ? '#94A3B8' : '#64748B' }]}>
              Explore our hand-curated luxury hotels and save your favorites here.
            </Text>
            <TouchableOpacity
              style={styles.exploreBtn}
              onPress={() => navigation.navigate('MainTabs', { screen: 'Explore' })}
            >
              <Text style={styles.exploreBtnText}>Explore Luxury Hotels</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={savedHotels}
            keyExtractor={item => String(item.id || item._id)}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <HotelCard
                hotel={item}
                isFavorite={true}
                onToggleFavorite={toggleFavorite}
                onPress={handleSelectHotel}
              />
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.primaryDark,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    backgroundColor: COLORS.primaryDark,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.white,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  content: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContainer: {
    padding: 20,
    paddingBottom: 120,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textDark,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 20,
  },
  exploreBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 16,
  },
  exploreBtnText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
  },
});
