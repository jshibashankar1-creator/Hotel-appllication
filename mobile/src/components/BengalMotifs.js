import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ImageBackground, Platform } from 'react-native';
import Svg, { Path, Circle, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';

const HERO_SUNSET_IMAGE = require('../../assets/hero-sunset-beach.jpg');
const HERO_MOONLIT_IMAGE = require('../../assets/hero-moonlit-beach.jpg');

/**
 * Bengal Stay Heritage Temple / Water Pavilion Logo
 * Matches Reference Screenshot 1: Curved architectural dome + water ripples
 */
export function BengalStayLogo({
  size = 32,
  showText = true,
  textColor = '#FF6A00',
  accentColor,
  iconColor = '#FF6A00',
}) {
  return (
    <View style={styles.logoRow}>
      <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
        {/* Top finial / kalasha */}
        <Circle cx="18" cy="5" r="1.5" fill={iconColor} />
        {/* Dome spire & curved chala roof outline */}
        <Path
          d="M18 6.5C16.5 10 12.5 13 8 16C12 17 24 17 28 16C23.5 13 19.5 10 18 6.5Z"
          stroke={iconColor}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Inner dome arches */}
        <Path
          d="M18 10C16 12.5 13.5 14.5 11 15.5C15 16 21 16 25 15.5C22.5 14.5 20 12.5 18 10Z"
          stroke={iconColor}
          strokeWidth="1.2"
        />
        {/* Supporting pillar lines */}
        <Path d="M11 17V21M18 17V21M25 17V21" stroke={iconColor} strokeWidth="1.6" strokeLinecap="round" />
        {/* Base terrace */}
        <Path d="M6 22H30" stroke={iconColor} strokeWidth="2" strokeLinecap="round" />
        {/* Water wave 1 */}
        <Path
          d="M4 25.5C7.5 24 11 27 15 25.5C19 24 22.5 27 26.5 25.5C28.5 24.8 30.5 25.2 32 25.5"
          stroke={iconColor}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {/* Water wave 2 */}
        <Path
          d="M6 29C9.5 27.5 13 30.5 17 29C21 27.5 24.5 30.5 28.5 29C29.8 28.5 31 28.8 32 29"
          stroke={iconColor}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </Svg>
      {showText && (
        <Text style={[styles.brandText, { color: textColor }]}>
          Bengal{' '}
          <Text style={accentColor ? { color: accentColor } : null}>Stay</Text>
        </Text>
      )}
    </View>
  );
}

/**
 * Bengal Lotus / Floral Motif
 * Matches Reference Screenshot 2 top right
 */
export function BengalLotusMotif({ size = 30, color = '#FF6A00' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      {/* Central petal */}
      <Path
        d="M16 4C14 8 13.5 13 16 19C18.5 13 18 8 16 4Z"
        fill={color}
      />
      {/* Left inner petal */}
      <Path
        d="M15 9C11 11.5 8 15 11 20C13.5 18 15 14 15 9Z"
        fill={color}
      />
      {/* Right inner petal */}
      <Path
        d="M17 9C21 11.5 24 15 21 20C18.5 18 17 14 17 9Z"
        fill={color}
      />
      {/* Left outer side petal */}
      <Path
        d="M12 15C7 16.5 4 20 8 23C11 22 13 19 12 15Z"
        fill={color}
      />
      {/* Right outer side petal */}
      <Path
        d="M20 15C25 16.5 28 20 24 23C21 22 19 19 20 15Z"
        fill={color}
      />
      {/* Base petal cradle */}
      <Path
        d="M9 24C13 26 19 26 23 24C21 23 11 23 9 24Z"
        fill={color}
      />
    </Svg>
  );
}

/**
 * Bengal Alpona Decorative Corner Flourish
 * Matches the decorative mandala / floral ornament in screenshots 1, 2, and 3
 */
export function BengalCornerFlourish({ size = 120, color = '#FF6A00', opacity = 0.15 }) {
  return (
    <View style={[styles.flourishContainer, { width: size, height: size, opacity }]} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
        {/* Concentric Paisley arcs */}
        <Path
          d="M100 0C70 0 30 20 15 50C0 80 0 100 0 100C0 100 20 100 50 85C80 70 100 30 100 0Z"
          stroke={color}
          strokeWidth="1.5"
        />
        <Path
          d="M100 20C75 20 45 35 30 60C20 80 15 95 15 95C15 95 30 90 50 80C70 65 95 45 100 20Z"
          stroke={color}
          strokeWidth="1"
          strokeDasharray="2 3"
        />
        <Circle cx="85" cy="15" r="4" stroke={color} strokeWidth="1" />
        <Circle cx="70" cy="30" r="3" stroke={color} strokeWidth="1" />
        <Circle cx="50" cy="50" r="3" stroke={color} strokeWidth="1" />
        <Circle cx="30" cy="70" r="3" stroke={color} strokeWidth="1" />
        <Circle cx="15" cy="85" r="4" stroke={color} strokeWidth="1" />
        {/* Petal flourishes */}
        <Path d="M80 0C78 15 85 22 100 20" stroke={color} strokeWidth="1.2" />
        <Path d="M60 0C58 25 70 35 100 40" stroke={color} strokeWidth="1.2" />
        <Path d="M40 0C38 35 55 50 100 60" stroke={color} strokeWidth="1.2" />
        <Path d="M0 40C35 38 50 55 60 100" stroke={color} strokeWidth="1.2" />
        <Path d="M0 60C25 58 35 70 40 100" stroke={color} strokeWidth="1.2" />
        <Path d="M0 80C15 78 22 85 20 100" stroke={color} strokeWidth="1.2" />
      </Svg>
    </View>
  );
}

/**
 * Cloche / Plate / Food Orders Icon
 * Matches the Orders icon in Screenshot 1
 */
export function OrdersTabIcon({ color = '#64748B', size = 24 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Top Handle Knob */}
      <Circle cx="12" cy="5" r="1.5" stroke={color} strokeWidth="1.8" />
      {/* Cloche Dome */}
      <Path
        d="M4 15C4 10.5 7.5 7 12 7C16.5 7 20 10.5 20 15"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* Platter Base */}
      <Path d="M2.5 18H21.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <Path d="M4 18C4.5 19.5 7 20.5 12 20.5C17 20.5 19.5 19.5 20 18" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Photorealistic Beach Sunset Hero Background (or Admin-configured dynamic background)
 * with subtle cream/peach readability overlay.
 * Integrated into HomeScreen top hero area without blocking touch or scroll.
 */
export function HomeSunsetHeroBackground({ width = 400, height = 345, isDark = false, heroConfig = null }) {
  const activeConfig = isDark ? (heroConfig?.dark_hero || {}) : heroConfig;
  const isEnabled = activeConfig?.enabled !== false;
  const rawUrl = activeConfig?.image_url && typeof activeConfig.image_url === 'string'
    ? activeConfig.image_url.trim()
    : '';
  const customUrl = /^https?:\/\/.+/i.test(rawUrl) ? rawUrl : null;
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  useEffect(() => {
    setImageLoadFailed(false);
  }, [customUrl, isDark]);

  const useCustom = Boolean(customUrl && !imageLoadFailed);
  const defaultImage = isDark ? HERO_MOONLIT_IMAGE : HERO_SUNSET_IMAGE;
  const imageSource = useCustom ? { uri: customUrl } : defaultImage;
  const resizeMode = activeConfig?.background_size === 'contain' ? 'contain' : 'cover';
  const posX = Number.isFinite(Number(activeConfig?.position_x)) ? Number(activeConfig.position_x) : 50;
  const posY = Number.isFinite(Number(activeConfig?.position_y)) ? Number(activeConfig.position_y) : 50;
  const overlayOpacity = Number.isFinite(Number(activeConfig?.overlay_opacity))
    ? Math.min(1, Math.max(0, Number(activeConfig.overlay_opacity)))
    : (isDark ? 0.45 : 0.35);

  // Map 0..100 position into subtle focal offset on native when cover is used, or objectPosition on web
  const dynamicImageStyle = Platform.OS === 'web'
    ? [styles.heroBgImageInner, { objectPosition: `${posX}% ${posY}%` }]
    : [
        styles.heroBgImageInner,
        resizeMode === 'cover' && (posX !== 50 || posY !== 50)
          ? {
              transform: [
                { translateX: ((50 - posX) / 50) * 18 },
                { translateY: ((50 - posY) / 50) * 14 },
              ],
            }
          : null,
      ];

  const topWashColor = isDark ? '#0F1115' : '#FFF5EB';
  const bottomWashColor = isDark ? '#0F1115' : '#FFFBF8';
  const leftWashColor = isDark ? '#0F1115' : '#FFF8F0';

  const overlayContent = (
    <Svg
      width="100%"
      height={height}
      viewBox="0 0 400 345"
      preserveAspectRatio="none"
    >
      <Defs>
        <LinearGradient id="heroTopFade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor={topWashColor} stopOpacity={Math.min(1, 0.55 + overlayOpacity * 0.45)} />
          <Stop offset="32%" stopColor={topWashColor} stopOpacity={Math.min(0.95, overlayOpacity * 0.9)} />
          <Stop offset="72%" stopColor={bottomWashColor} stopOpacity={Math.min(0.85, overlayOpacity * 0.35)} />
          <Stop offset="88%" stopColor={bottomWashColor} stopOpacity="0.68" />
          <Stop offset="100%" stopColor={bottomWashColor} stopOpacity="1" />
        </LinearGradient>
        <LinearGradient id="heroLeftReadability" x1="0" y1="0.35" x2="0.65" y2="0.55">
          <Stop offset="0%" stopColor={leftWashColor} stopOpacity={Math.min(0.95, 0.45 + overlayOpacity * 0.7)} />
          <Stop offset="55%" stopColor={leftWashColor} stopOpacity={Math.min(0.7, overlayOpacity * 0.6)} />
          <Stop offset="100%" stopColor={leftWashColor} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="400" height="345" fill="url(#heroLeftReadability)" />
      <Rect x="0" y="0" width="400" height="345" fill="url(#heroTopFade)" />
    </Svg>
  );

  if (!isEnabled) {
    return (
      <View style={[styles.heroBgContainer, { height, backgroundColor: '#FFF5EB' }]} pointerEvents="none">
        {overlayContent}
      </View>
    );
  }

  return (
    <View
      style={[styles.heroBgContainer, { height }]}
      pointerEvents="none"
    >
      <ImageBackground
        key={useCustom ? customUrl : 'default-hero'}
        source={imageSource}
        resizeMode={resizeMode}
        style={styles.heroBgImage}
        imageStyle={dynamicImageStyle}
        onError={(e) => {
          if (useCustom) {
            console.warn('[HomeSunsetHeroBackground] Failed to load remote hero image, falling back to default:', customUrl, e?.nativeEvent?.error);
            setImageLoadFailed(true);
          }
        }}
      >
        {overlayContent}
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginLeft: 8,
    fontFamily: 'serif',
  },
  flourishContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
  },
  heroBgContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  heroBgImage: {
    width: '100%',
    height: '100%',
  },
  heroBgImageInner: {
    width: '100%',
    height: '100%',
  },
});
