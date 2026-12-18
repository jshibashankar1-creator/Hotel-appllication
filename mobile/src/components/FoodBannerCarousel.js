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
import carouselLogic from './foodBannerCarouselLogic';

const { width } = Dimensions.get('window');
const FOOD_ORANGE = '#FF6A00';
export const FOOD_HERO_VERTICAL_INSET = 14;
export const FOOD_HERO_HORIZONTAL_INSET = 16;
const BANNER_WIDTH = Math.min(width - 40, 520);
const BANNER_HEIGHT = Math.min(Math.round(BANNER_WIDTH * 0.4), 148);
const DEFAULT_AUTOPLAY_INTERVAL = 3500;

const {
  buildLoopingSlides,
  getActiveFoodBanners,
  getBannerImage,
  getNextPhysicalIndex,
  getSlideState,
} = carouselLogic;

export { getActiveFoodBanners };
export const getActiveGlobalFoodBanners = carouselLogic.getActiveGlobalFoodBanners;

export default function FoodBannerCarousel({
  banners = [],
  isActive = true,
  onBannerPress,
  containerWidth = BANNER_WIDTH,
  containerHeight = BANNER_HEIGHT,
  hero = false,
  loop = false,
  keepFailedBanners = false,
  autoplayInterval = DEFAULT_AUTOPLAY_INTERVAL,
  imageResizeMode = 'cover',
  cardBackgroundColor = '#1E293B',
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [appStateVisible, setAppStateVisible] = useState(AppState.currentState === 'active');
  const [failedIds, setFailedIds] = useState({});
  const flatListRef = useRef(null);
  const timerRef = useRef(null);
  const cloneResetTimerRef = useRef(null);
  const isDraggingRef = useRef(false);
  const indexRef = useRef(0);

  const activeBanners = useMemo(() => getActiveFoodBanners(banners), [banners]);
  const visibleBanners = useMemo(
    () => keepFailedBanners
      ? activeBanners
      : activeBanners.filter((banner, idx) => (
        !failedIds[`${String(banner.id || banner._id || idx)}:${getBannerImage(banner)}`]
      )),
    [activeBanners, failedIds, keepFailedBanners]
  );
  const slides = useMemo(
    () => buildLoopingSlides(visibleBanners, loop),
    [visibleBanners, loop]
  );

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
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [visibleBanners.length]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setAppStateVisible(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const initialPhysicalIndex = loop && visibleBanners.length > 1 ? 1 : 0;
    indexRef.current = initialPhysicalIndex;
    isDraggingRef.current = false;
    setCurrentIndex(0);
    flatListRef.current?.scrollToOffset({
      offset: initialPhysicalIndex * containerWidth,
      animated: false,
    });
  }, [visibleBanners, loop, containerWidth]);

  useEffect(() => {
    const stopTimer = () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (cloneResetTimerRef.current) {
        clearTimeout(cloneResetTimerRef.current);
        cloneResetTimerRef.current = null;
      }
    };

    stopTimer();
    if (!isActive || !appStateVisible || visibleBanners.length <= 1) {
      return stopTimer;
    }

    timerRef.current = setInterval(() => {
      if (isDraggingRef.current) return;
      const nextPhysicalIndex = getNextPhysicalIndex(
        indexRef.current,
        visibleBanners.length,
        loop
      );
      if (!loop) {
        indexRef.current = nextPhysicalIndex;
        setCurrentIndex(nextPhysicalIndex);
      } else {
        const slideState = getSlideState(nextPhysicalIndex, visibleBanners.length, true);
        indexRef.current = nextPhysicalIndex;
        setCurrentIndex(slideState.logicalIndex);
        if (slideState.shouldReset) {
          if (cloneResetTimerRef.current) clearTimeout(cloneResetTimerRef.current);
          cloneResetTimerRef.current = setTimeout(() => {
            indexRef.current = slideState.physicalIndex;
            flatListRef.current?.scrollToOffset({
              offset: slideState.physicalIndex * containerWidth,
              animated: false,
            });
          }, 450);
        }
      }
      flatListRef.current?.scrollToOffset({
        offset: nextPhysicalIndex * containerWidth,
        animated: true,
      });
    }, autoplayInterval);

    return stopTimer;
  }, [isActive, appStateVisible, visibleBanners.length, loop, containerWidth, autoplayInterval]);

  if (visibleBanners.length === 0) {
    return null;
  }

  const handleMomentumEnd = (e) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const physicalIndex = Math.round(offsetX / containerWidth);
    const slideState = getSlideState(physicalIndex, visibleBanners.length, loop);
    indexRef.current = slideState.physicalIndex;
    setCurrentIndex(slideState.logicalIndex);
    if (slideState.shouldReset) {
      flatListRef.current?.scrollToOffset({
        offset: slideState.physicalIndex * containerWidth,
        animated: false,
      });
    }
    isDraggingRef.current = false;
  };

  const renderItem = ({ item, index }) => {
    const slideState = getSlideState(index, visibleBanners.length, loop);
    const key = String(item.id || item._id || slideState.logicalIndex);
    const uri = getBannerImage(item);
    const imageKey = `${key}:${uri}`;
    const imageFailed = failedIds[imageKey];
    if ((!uri || imageFailed) && !keepFailedBanners) return null;
    const cardWidth = hero
      ? Math.max(1, containerWidth - FOOD_HERO_HORIZONTAL_INSET * 2)
      : containerWidth;
    const cardHeight = hero
      ? Math.max(1, containerHeight - FOOD_HERO_VERTICAL_INSET * 2)
      : containerHeight;

    return (
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={() => onBannerPress && onBannerPress(item)}
        style={[styles.bannerSlide, { width: containerWidth, height: containerHeight }]}
      >
        <View
          style={[
            styles.bannerCard,
            { width: cardWidth, height: cardHeight, backgroundColor: cardBackgroundColor },
          ]}
        >
          {uri && !imageFailed ? (
            <Image
              source={{ uri }}
              style={styles.bannerImage}
              resizeMode={imageResizeMode}
              onError={() => setFailedIds((prev) => ({ ...prev, [imageKey]: true }))}
            />
          ) : (
            <View style={styles.failedImageBackground} />
          )}
          <View style={styles.overlay}>
            <View style={styles.topRow}>
              {/* Offer badge rendering commented out (preserved for future restore)
              {item.offerText ? (
                <View style={styles.offerBadge}>
                  <Text style={styles.offerText}>{item.offerText}</Text>
                </View>
              ) : <View />}
              */}
              <View />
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
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View
      style={[
        styles.wrapper,
        { width: containerWidth, height: containerHeight, marginBottom: hero ? 0 : 16 },
        hero && styles.heroWrapper,
      ]}
    >
      <FlatList
        ref={flatListRef}
        data={slides}
        keyExtractor={(item, idx) => `${String(item.id || item._id || idx)}-slide-${idx}`}
        renderItem={renderItem}
        style={{ height: containerHeight, width: '100%' }}
        horizontal
        pagingEnabled
        initialScrollIndex={loop && visibleBanners.length > 1 ? 1 : 0}
        snapToInterval={containerWidth}
        snapToAlignment="start"
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => { isDraggingRef.current = true; }}
        onScrollEndDrag={(event) => {
          if (!event.nativeEvent.velocity?.x) handleMomentumEnd(event);
        }}
        onMomentumScrollEnd={handleMomentumEnd}
        getItemLayout={(_, index) => ({
          length: containerWidth,
          offset: containerWidth * index,
          index,
        })}
      />

      {visibleBanners.length > 1 ? (
        <View style={[styles.dotsRow, hero && styles.heroDotsRow]}>
          {visibleBanners.map((_, idx) => (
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
  heroWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  bannerSlide: {
    alignItems: 'center',
    justifyContent: 'center',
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
  heroDotsRow: {
    position: 'absolute',
    bottom: 2,
    left: 0,
    right: 0,
    marginTop: 0,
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
