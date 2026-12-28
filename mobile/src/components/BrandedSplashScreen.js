import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, StatusBar, Platform } from 'react-native';
import Svg, { Defs, RadialGradient, LinearGradient, Stop, Rect, Circle } from 'react-native-svg';
import { BengalStayLogo } from './BengalMotifs';

export default function BrandedSplashScreen({ isReady = false, onFinish }) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;
  const containerOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 7,
        tension: 48,
        useNativeDriver: useNative,
      }),
    ]).start();
  }, [fadeAnim, scaleAnim]);

  useEffect(() => {
    if (!isReady) return;
    const timer = setTimeout(() => {
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: Platform.OS !== 'web',
      }).start(({ finished }) => {
        if (finished && typeof onFinish === 'function') {
          onFinish();
        }
      });
    }, 280);
    return () => clearTimeout(timer);
  }, [isReady, containerOpacity, onFinish]);

  return (
    <Animated.View style={[styles.container, { opacity: containerOpacity }]}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFF5EA" />

      {/* Warm cream background with soft orange gradient accents */}
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="creamBase" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFF5EA" stopOpacity="1" />
            <Stop offset="0.6" stopColor="#FFF8F1" stopOpacity="1" />
            <Stop offset="1" stopColor="#FFEAD5" stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id="topGlow" cx="85%" cy="14%" rx="42%" ry="32%">
            <Stop offset="0" stopColor="#F47721" stopOpacity="0.16" />
            <Stop offset="1" stopColor="#FFF5EA" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="bottomGlow" cx="15%" cy="88%" rx="45%" ry="35%">
            <Stop offset="0" stopColor="#F47721" stopOpacity="0.14" />
            <Stop offset="1" stopColor="#FFF5EA" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#creamBase)" />
        <Circle cx="85" cy="14" r="40" fill="url(#topGlow)" />
        <Circle cx="15" cy="88" r="42" fill="url(#bottomGlow)" />
      </Svg>

      {/* Center Branded Logo + Typography */}
      <Animated.View
        style={[
          styles.brandBox,
          {
            opacity: fadeAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <View style={styles.logoHalo}>
          <BengalStayLogo
            size={88}
            showText={false}
            iconColor="#F47721"
          />
        </View>

        <Text style={styles.brandTitle}>
          <Text style={styles.bengalText}>Bengal </Text>
          <Text style={styles.stayText}>Stay</Text>
        </Text>

        <View style={styles.accentDivider} />

        <Text style={styles.tagline}>LUXURY STAYS &amp; LOCAL DINING</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFF5EA',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  brandBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  logoHalo: {
    width: 126,
    height: 126,
    borderRadius: 63,
    backgroundColor: 'rgba(244, 119, 33, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(244, 119, 33, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  brandTitle: {
    fontSize: 36,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.6,
  },
  bengalText: {
    color: '#172033',
  },
  stayText: {
    color: '#F47721',
  },
  accentDivider: {
    width: 44,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#F47721',
    marginTop: 12,
    marginBottom: 10,
    opacity: 0.85,
  },
  tagline: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 2.2,
    color: '#7C5A43',
  },
});
