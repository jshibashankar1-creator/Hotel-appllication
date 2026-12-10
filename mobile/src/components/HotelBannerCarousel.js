import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  useWindowDimensions,
  Image,
  TouchableOpacity,
  Platform,
  AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import carouselLogic from './hotelBannerCarouselLogic';

const { buildLoopingSlides, getSlideState, shouldAutoPlay } = carouselLogic;
const AUTOPLAY_INTERVAL = 3000;

export default function HotelBannerCarousel({
  banners,
  onBannerPress,
  autoplayInterval = AUTOPLAY_INTERVAL,
}) {
  const { width: screenWidth } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const fallbackWidth = Math.min(Math.max(screenWidth - 32, 1), 540);
  const carouselWidth = measuredWidth > 0 ? Math.min(measuredWidth, 540) : fallbackWidth;
  const carouselHeight = Math.min(Math.round(carouselWidth * 0.52), 210);
  const isFocused = useIsFocused();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState ? AppState.currentState === 'active' : true);
  const [failedImages, setFailedImages] = useState({});
  const flatListRef = useRef(null);
  const timerRef = useRef(null);
  const cloneResetTimerRef = useRef(null);
  const resumeTimerRef = useRef(null);
  const physicalIndexRef = useRef(0);
  const isDraggingRef = useRef(false);

  const validBanners = useMemo(() => (
    Array.isArray(banners)
      ? banners
        .filter(b => b && b.is_active !== false)
        .sort((a, b) => {
          const orderDiff = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
          if (orderDiff !== 0) return orderDiff;
          return new Date(a.created_at || 0) - new Date(b.created_at || 0);
        })
      : []
  ), [banners]);
  const slides = useMemo(() => buildLoopingSlides(validBanners), [validBanners]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setIsAppActive(nextState === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const initialPhysicalIndex = validBanners.length > 1 ? 1 : 0;
    physicalIndexRef.current = initialPhysicalIndex;
    isDraggingRef.current = false;
    setCurrentIndex(0);
    setTimeout(() => {
      flatListRef.current?.scrollToOffset({
        offset: initialPhysicalIndex * carouselWidth,
        animated: false,
      });
    }, 30);
  }, [validBanners, carouselWidth]);

  useEffect(() => {
    const clearTimers = () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (cloneResetTimerRef.current) {
        clearTimeout(cloneResetTimerRef.current);
        cloneResetTimerRef.current = null;
      }
      if (resumeTimerRef.current) {
        clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
    };

    clearTimers();
    if (!shouldAutoPlay(validBanners.length, isFocused, isAppActive)) {
      return clearTimers;
    }

    timerRef.current = setInterval(() => {
      if (isDraggingRef.current || !flatListRef.current) return;
      const nextPhysicalIndex = physicalIndexRef.current + 1;
      const slideState = getSlideState(nextPhysicalIndex, validBanners.length);

      physicalIndexRef.current = nextPhysicalIndex;
      setCurrentIndex(slideState.logicalIndex);

      flatListRef.current.scrollToOffset({
        offset: nextPhysicalIndex * carouselWidth,
        animated: true,
      });

      // On Expo Web, programmatic scrollToOffset does not reliably fire onMomentumScrollEnd,
      // so schedule the silent clone reset explicitly after the slide transition finishes.
      if (slideState.shouldReset) {
        if (cloneResetTimerRef.current) clearTimeout(cloneResetTimerRef.current);
        cloneResetTimerRef.current = setTimeout(() => {
          physicalIndexRef.current = slideState.physicalIndex;
          flatListRef.current?.scrollToOffset({
            offset: slideState.physicalIndex * carouselWidth,
            animated: false,
          });
        }, 450);
      }
    }, autoplayInterval);

    return clearTimers;
  }, [validBanners.length, isFocused, isAppActive, carouselWidth, autoplayInterval]);

  const handleInteractionStart = () => {
    isDraggingRef.current = true;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  };

  const handleInteractionEnd = () => {
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = setTimeout(() => {
      isDraggingRef.current = false;
    }, 1500);
  };

  const handleContainerLayout = (event) => {
    const layoutWidth = Math.round(event.nativeEvent.layout.width - 32);
    if (layoutWidth > 100 && Math.abs(layoutWidth - measuredWidth) > 1) {
      setMeasuredWidth(layoutWidth);
    }
  };

  const updateIndexFromOffset = (offsetX, resetClone) => {
    if (validBanners.length === 0 || carouselWidth <= 0) return;
    const physicalIndex = Math.round(offsetX / carouselWidth);
    const slideState = getSlideState(physicalIndex, validBanners.length);
    setCurrentIndex(slideState.logicalIndex);

    if (resetClone) {
      physicalIndexRef.current = slideState.physicalIndex;
      if (slideState.shouldReset) {
        if (cloneResetTimerRef.current) {
          clearTimeout(cloneResetTimerRef.current);
          cloneResetTimerRef.current = null;
        }
        flatListRef.current?.scrollToOffset({
          offset: slideState.physicalIndex * carouselWidth,
          animated: false,
        });
      }
    }
  };

  const handleMomentumScrollEnd = (event) => {
    updateIndexFromOffset(event.nativeEvent.contentOffset.x, true);
    handleInteractionEnd();
  };

  if (validBanners.length === 0) {
    return null;
  }

  const renderItem = ({ item, index }) => {
    const logicalSlide = getSlideState(index, validBanners.length).logicalIndex;
    const bannerKey = item.id || `promo-banner-${logicalSlide}`;
    const rawImageUrl = item.image_url || item.cover_image;
    const isImageFailed = failedImages[bannerKey];
    const bannerTitle = item.title && item.title.trim() ? item.title.trim() : null;

    return (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => onBannerPress && onBannerPress(item)}
        style={[styles.card, { width: carouselWidth, height: carouselHeight }]}
      >
        {rawImageUrl && !isImageFailed ? (
          <Image
            source={{ uri: rawImageUrl }}
            style={styles.image}
            resizeMode="cover"
            onError={() => {
              setFailedImages(prev => ({ ...prev, [bannerKey]: true }));
            }}
          />
        ) : (
          <View style={styles.fallbackBackground}>
            <Ionicons name="sparkles-outline" size={32} color="#007A8C" />
          </View>
        )}

        {/* Gradient dark overlay for text contrast */}
        <View style={styles.overlay} />

        {/* Badge & Title Content */}
        <View style={styles.badgeRow}>
          <View style={[styles.badge, item.fallback && styles.fallbackBadge]}>
            <Text style={styles.badgeText}>
              {item.fallback ? 'FEATURED STAY' : 'SPECIAL OFFER'}
            </Text>
          </View>
          {validBanners.length > 1 && (
            <View style={styles.counterBadge}>
              <Text style={styles.counterBadgeText}>
                {logicalSlide + 1}/{validBanners.length}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.contentBottom}>
          {bannerTitle ? (
            <Text style={styles.title} numberOfLines={2}>
              {bannerTitle}
            </Text>
          ) : (
            <Text style={styles.title} numberOfLines={1}>
              {item.fallback ? 'Exclusive Stay' : 'Exclusive Hotel Offer'}
            </Text>
          )}
          <View style={styles.actionRow}>
            <Text style={styles.actionText}>
              {item.fallback ? 'Explore Rooms' : 'View Offer'}
            </Text>
            <Ionicons name="arrow-forward" size={13} color="#FCD34D" style={{ marginLeft: 3 }} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container} onLayout={handleContainerLayout}>
      <FlatList
        ref={flatListRef}
        data={slides}
        renderItem={renderItem}
        keyExtractor={(item, index) => `${item.id || `promo-${index}`}-slide-${index}`}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={validBanners.length > 1 ? 1 : 0}
        onScroll={(event) => updateIndexFromOffset(event.nativeEvent.contentOffset.x, false)}
        scrollEventThrottle={16}
        onTouchStart={handleInteractionStart}
        onTouchEnd={handleInteractionEnd}
        onScrollBeginDrag={handleInteractionStart}
        onScrollEndDrag={(event) => {
          if (!event.nativeEvent.velocity?.x) {
            handleMomentumScrollEnd(event);
          } else {
            handleInteractionEnd();
          }
        }}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        snapToInterval={carouselWidth}
        snapToAlignment="center"
        decelerationRate="fast"
        contentContainerStyle={{ alignItems: 'center' }}
        style={{ width: carouselWidth, height: carouselHeight }}
        getItemLayout={(_, index) => ({
          length: carouselWidth,
          offset: carouselWidth * index,
          index,
        })}
      />

      {/* Pagination Dots */}
      {validBanners.length > 1 && (
        <View style={styles.paginationDots}>
          {validBanners.map((_, i) => (
            <View
              key={`dot-${i}`}
              style={[
                styles.dot,
                i === currentIndex ? styles.activeDot : styles.inactiveDot,
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 18,
    marginBottom: 6,
    width: '100%',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
    justifyContent: 'space-between',
    padding: 14,
    ...Platform.select({
      web: {
        boxShadow: '0 4px 14px rgba(15, 23, 42, 0.15)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.2,
        shadowRadius: 6,
        elevation: 4,
      },
    }),
  },
  image: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  fallbackBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 2,
  },
  badge: {
    backgroundColor: '#FF6A00',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  fallbackBadge: {
    backgroundColor: '#E65C00',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  counterBadge: {
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  counterBadgeText: {
    color: '#F8FAFC',
    fontSize: 10,
    fontWeight: '700',
  },
  contentBottom: {
    zIndex: 2,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    marginBottom: 6,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionText: {
    color: '#FCD34D',
    fontSize: 12,
    fontWeight: '700',
    marginRight: 4,
  },
  paginationDots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  dot: {
    height: 5,
    borderRadius: 3,
    marginHorizontal: 3,
  },
  activeDot: {
    width: 18,
    backgroundColor: '#FF6A00',
  },
  inactiveDot: {
    width: 6,
    backgroundColor: '#CBD5E1',
  },
});
