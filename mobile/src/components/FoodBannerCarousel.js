import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Dimensions,
  Image,
  TouchableOpacity,
  AppState,
} from 'react-native';

const { width } = Dimensions.get('window');
const FOOD_ORANGE = '#FF6A00';
const BANNER_WIDTH = Math.min(width - 40, 520);
const BANNER_HEIGHT = Math.min(Math.round(BANNER_WIDTH * 0.4), 148);

function getBannerImage(banner) {
  const image = banner?.image || banner?.image_url || banner?.imageUrl;
  return typeof image === 'string' ? image.trim() : '';
}

export default function FoodBannerCarousel({ banners = [], isActive = true, onBannerPress }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [appStateVisible, setAppStateVisible] = useState(AppState.currentState === 'active');
  const [failedIds, setFailedIds] = useState({});
  const flatListRef = useRef(null);
  const timerRef = useRef(null);
  const isDraggingRef = useRef(false);
  const indexRef = useRef(0);

  const activeBanners = useMemo(() => {
    if (!Array.isArray(banners)) return [];
    return banners
      .filter((b) => (
        b &&
        b.isActive !== false &&
        b.is_active !== false &&
        b.isPublished !== false &&
        b.is_published !== false &&
        getBannerImage(b)
      ))
      .sort((a, b) => (
        (Number(a.displayOrder ?? a.display_order ?? a.sort_order) || 0) -
        (Number(b.displayOrder ?? b.display_order ?? b.sort_order) || 0)
      ));
  }, [banners]);

  useEffect(() => {
    if (__DEV__) {
      console.log('[FoodBannerCarousel] mounted');
    }
  }, []);

  useEffect(() => {
    if (!__DEV__) return;
    console.log('[FoodBannerCarousel] render data:', {
      receivedCount: Array.isArray(banners) ? banners.length : 0,
      activeCount: activeBanners.length,
    });
    if (isActive && activeBanners.length === 0) {
      console.warn(
        `[FoodBannerCarousel] hidden: ${!Array.isArray(banners) || banners.length === 0
          ? 'no banner data is currently available to render'
          : 'no banners are active, published, and have a valid image URL'}.`
      );
    }
  }, [banners, activeBanners.length, isActive]);

  useEffect(() => {
    indexRef.current = 0;
    setCurrentIndex(0);
  }, [activeBanners.length]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setAppStateVisible(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const stopTimer = () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };

    stopTimer();
    if (!isActive || !appStateVisible || activeBanners.length <= 1) {
      return stopTimer;
    }

    timerRef.current = setInterval(() => {
      if (isDraggingRef.current) return;
      const nextIdx = (indexRef.current + 1) % activeBanners.length;
      indexRef.current = nextIdx;
      setCurrentIndex(nextIdx);
      if (flatListRef.current) {
        flatListRef.current.scrollToIndex({ index: nextIdx, animated: true });
      }
    }, 4000);

    return stopTimer;
  }, [isActive, appStateVisible, activeBanners.length]);

  if (activeBanners.length === 0) {
    return null;
  }

  const handleMomentumEnd = (e) => {
    isDraggingRef.current = false;
    const offsetX = e.nativeEvent.contentOffset.x;
    const idx = Math.round(offsetX / BANNER_WIDTH);
    if (idx >= 0 && idx < activeBanners.length) {
      indexRef.current = idx;
      setCurrentIndex(idx);
    }
  };

  const renderItem = ({ item, index }) => {
    const key = String(item.id || item._id || index);
    const uri = getBannerImage(item);
    if (!uri || failedIds[key]) return null;

    return (
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={() => onBannerPress && onBannerPress(item)}
        style={styles.bannerCard}
      >
        <Image
          source={{ uri }}
          style={styles.bannerImage}
          resizeMode="cover"
          onError={() => setFailedIds((prev) => ({ ...prev, [key]: true }))}
        />
        <View style={styles.overlay}>
          <View style={styles.topRow}>
            {item.offerText ? (
              <View style={styles.offerBadge}>
                <Text style={styles.offerText}>{item.offerText}</Text>
              </View>
            ) : <View />}
          </View>

          <View style={styles.bottomRow}>
            <View style={{ flex: 1, marginRight: 10 }}>
              {item.title ? (
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
              ) : null}
              {item.subtitle ? (
                <Text style={styles.subtitle} numberOfLines={2}>
                  {item.subtitle}
                </Text>
              ) : null}
            </View>
            {item.ctaLabel ? (
              <View style={styles.ctaButton}>
                <Text style={styles.ctaText}>{item.ctaLabel}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.wrapper}>
      <FlatList
        ref={flatListRef}
        data={activeBanners}
        keyExtractor={(item, idx) => String(item.id || item._id || idx)}
        renderItem={renderItem}
        style={{ height: BANNER_HEIGHT, width: '100%' }}
        horizontal
        pagingEnabled
        snapToInterval={BANNER_WIDTH}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => { isDraggingRef.current = true; }}
        onMomentumScrollEnd={handleMomentumEnd}
        getItemLayout={(_, index) => ({
          length: BANNER_WIDTH,
          offset: BANNER_WIDTH * index,
          index,
        })}
      />

      {activeBanners.length > 1 ? (
        <View style={styles.dotsRow}>
          {activeBanners.map((_, idx) => (
            <View
              key={idx}
              style={[
                styles.dot,
                currentIndex === idx ? styles.dotActive : styles.dotInactive,
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: BANNER_WIDTH,
    minHeight: BANNER_HEIGHT,
    marginBottom: 16,
    alignItems: 'center',
  },
  bannerCard: {
    width: BANNER_WIDTH,
    height: BANNER_HEIGHT,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    padding: 14,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  offerBadge: {
    backgroundColor: FOOD_ORANGE,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  offerText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    color: '#E2E8F0',
    fontSize: 12,
    marginTop: 2,
  },
  ctaButton: {
    backgroundColor: FOOD_ORANGE,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    gap: 6,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    width: 18,
    backgroundColor: FOOD_ORANGE,
  },
  dotInactive: {
    width: 6,
    backgroundColor: '#CBD5E1',
  },
});
