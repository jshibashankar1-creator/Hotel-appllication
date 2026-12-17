import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ImageBackground,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';
import { BengalStayLogo, BengalCornerFlourish } from './BengalMotifs';

const RESORT_HEADER_REMOTE =
  'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80';
const RESORT_HEADER_FALLBACK = require('../../assets/hero-sunset-beach.jpg');

/**
 * Shared luxury resort hero banner for Login and Signup screens.
 * Renders the resort image, top-left brand wash, dual-layer asymmetric flowing
 * champagne-gold + golden-orange wave, and subtle left-edge floral motif.
 */
export default function AuthHeroBanner({
  height = 240,
  pageBg = '#FFF8F0',
  isDark = false,
  canGoBack = false,
  onBack,
  gradientPrefix = 'authHero',
}) {
  const [headerImgFailed, setHeaderImgFailed] = useState(false);

  const washId = `${gradientPrefix}TopWash`;
  const champagneId = `${gradientPrefix}ChampagneWave`;
  const goldLineId = `${gradientPrefix}GoldLine`;

  return (
    <View style={[styles.heroContainer, { height, backgroundColor: pageBg }]}>
      <ImageBackground
        source={headerImgFailed ? RESORT_HEADER_FALLBACK : { uri: RESORT_HEADER_REMOTE }}
        resizeMode="cover"
        style={styles.heroImage}
        onError={() => setHeaderImgFailed(true)}
      >
        {/* Single full-width SVG overlay for top brand wash + bottom curved wave + gold accent */}
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 400 220"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            {/* Soft cream/off-white wash behind top-left Bengal Stay branding */}
            <LinearGradient id={washId} x1="0" y1="0" x2="0.78" y2="0.68">
              <Stop offset="0%" stopColor={pageBg} stopOpacity="0.98" />
              <Stop offset="52%" stopColor={pageBg} stopOpacity="0.9" />
              <Stop offset="84%" stopColor={pageBg} stopOpacity="0.22" />
              <Stop offset="100%" stopColor={pageBg} stopOpacity="0" />
            </LinearGradient>

            {/* Wider soft champagne-gold wave gradient */}
            <LinearGradient id={champagneId} x1="0" y1="0.5" x2="1" y2="0.5">
              <Stop offset="0%" stopColor={isDark ? '#4B3423' : '#F8E3C8'} stopOpacity="0.95" />
              <Stop offset="50%" stopColor={isDark ? '#694326' : '#F3CA9B'} stopOpacity="0.94" />
              <Stop offset="100%" stopColor={isDark ? '#4B3423' : '#F9E8D2'} stopOpacity="0.92" />
            </LinearGradient>

            {/* Thin champagne-gold curved accent line gradient */}
            <LinearGradient id={goldLineId} x1="0" y1="0.5" x2="1" y2="0.5">
              <Stop offset="0%" stopColor="#F4B062" stopOpacity="0.92" />
              <Stop offset="50%" stopColor="#D99B38" stopOpacity="0.98" />
              <Stop offset="100%" stopColor="#F2A450" stopOpacity="0.92" />
            </LinearGradient>
          </Defs>

          {/* Curved top-left cream wash for logo & tagline readability */}
          <Path
            d="M 0 0 L 375 0 C 315 56, 205 98, 0 92 Z"
            fill={`url(#${washId})`}
          />

          {/* Wider soft champagne-gold wave directly beneath the photo curve */}
          <Path
            d="M 0 140 C 110 205, 275 205, 400 118 L 400 132 C 275 218, 110 218, 0 156 Z"
            fill={`url(#${champagneId})`}
          />

          {/* Cream background continuing immediately below the curved wave */}
          <Path
            d="M 0 155 C 110 217, 275 217, 400 131 L 400 222 L 0 222 Z"
            fill={pageBg}
          />

          {/* Thin champagne-gold accent line following the exact same bottom curve */}
          <Path
            d="M 0 140 C 110 205, 275 205, 400 118"
            stroke={`url(#${goldLineId})`}
            strokeWidth="2.8"
            fill="none"
          />
        </Svg>

        {/* Subtle floral decoration near the left edge of the wave (aspect-locked) */}
        <View style={styles.leftWaveFloral} pointerEvents="none">
          <BengalCornerFlourish
            size={112}
            color="#E89A54"
            opacity={isDark ? 0.14 : 0.22}
          />
        </View>

        {/* Top Branding + Optional Back Button */}
        <View style={styles.heroTopRow}>
          <View>
            <BengalStayLogo
              size={32}
              showText={true}
              textColor={isDark ? '#F8FAFC' : '#1A1A2E'}
              accentColor="#FF6A00"
              iconColor="#FF6A00"
            />
            <Text style={[styles.brandTagline, { color: isDark ? '#CBD5E1' : '#6B7280' }]}>
              Hotels • Stays • Food
            </Text>
          </View>

          {canGoBack ? (
            <TouchableOpacity
              style={[
                styles.backButton,
                {
                  backgroundColor: isDark ? 'rgba(30,41,59,0.88)' : 'rgba(255,255,255,0.92)',
                  borderColor: isDark ? '#334155' : '#FFD6BA',
                },
              ]}
              onPress={onBack}
              activeOpacity={0.75}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="arrow-back" size={19} color={isDark ? '#F8FAFC' : '#1A1A2E'} />
            </TouchableOpacity>
          ) : null}
        </View>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  heroContainer: {
    width: '100%',
    overflow: 'hidden',
  },
  heroImage: {
    width: '100%',
    height: '100%',
    justifyContent: 'flex-start',
  },
  leftWaveFloral: {
    position: 'absolute',
    left: -10,
    bottom: -14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: Platform.OS === 'android' ? 14 : 10,
  },
  brandTagline: {
    fontSize: 11.5,
    fontWeight: '600',
    marginLeft: 40,
    marginTop: -2,
    letterSpacing: 0.3,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
