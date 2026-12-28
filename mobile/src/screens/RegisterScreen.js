import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  StatusBar,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { useNotifications } from '../context/NotificationContext';
import { useWishlist } from '../context/WishlistContext';
import { mobileApi } from '../services/api';
import { BengalCornerFlourish } from '../components/BengalMotifs';
import AuthHeroBanner from '../components/AuthHeroBanner';

export default function RegisterScreen({ route, navigation }) {
  const returnTo = route.params?.returnTo;
  const bookingState = route.params?.bookingState;
  const { isDark } = useTheme();
  const { refreshNotifications, syncPushToken } = useNotifications();
  const { refreshWishlist } = useWishlist();
  const { height: windowHeight } = useWindowDimensions();
  const heroHeight = Math.min(240, Math.max(185, Math.round(windowHeight * 0.24)));

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const canGoBack = navigation.canGoBack();
  const pageBg = isDark ? '#0F172A' : '#FFF8F0';

  const handleRegister = async () => {
    if (!name.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!phone.trim()) {
      setErrorMessage('Please enter your phone number.');
      return;
    }
    if (!password.trim() || password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setErrorMessage('Please accept the Terms of Service and Privacy Policy to continue.');
      return;
    }

    try {
      setLoading(true);
      setErrorMessage(null);
      await mobileApi.register(name.trim(), email.trim(), password, phone.trim());
      refreshWishlist({ silent: true });
      refreshNotifications({ silent: true });
      syncPushToken();
      if (returnTo) {
        navigation.replace(returnTo, bookingState);
      } else {
        navigation.replace('MainTabs');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const isFormValid = Boolean(
    name.trim() &&
    email.trim() &&
    phone.trim() &&
    password.trim().length >= 6 &&
    confirmPassword === password &&
    acceptedTerms
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: pageBg }]} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={pageBg}
        translucent={false}
      />

      {/* Subtle corner heritage flourish */}
      <View style={styles.bottomFlourish} pointerEvents="none">
        <BengalCornerFlourish size={135} color="#FF6A00" opacity={isDark ? 0.08 : 0.11} />
      </View>

      <View style={styles.responsiveWrapper}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.container}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Shared Curved Luxury Resort Hero Header */}
            <AuthHeroBanner
              height={heroHeight}
              pageBg={pageBg}
              isDark={isDark}
              canGoBack={canGoBack}
              onBack={() => navigation.goBack()}
              gradientPrefix="registerHero"
            />

            {/* Full-Width Cream Surface Continuing Smoothly Below Wave */}
            <View
              style={[
                styles.formSheet,
                {
                  backgroundColor: pageBg,
                },
              ]}
            >
              <View style={styles.headerSection}>
                <Text style={[styles.welcomeTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Create an Account
                </Text>
                <Text style={[styles.welcomeSubtitle, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                  Join Bengal Stay and start your journey
                </Text>
              </View>

              {errorMessage ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle-outline" size={18} color="#DC2626" style={{ marginRight: 8 }} />
                  <Text style={styles.errorBannerText}>{errorMessage}</Text>
                </View>
              ) : null}

              {/* Full Name */}
              <View style={styles.formGroup}>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E5E7EB',
                    },
                  ]}
                >
                  <Ionicons name="person-outline" size={18} color={isDark ? '#94A3B8' : '#4B5563'} style={styles.inputPrefixIcon} />
                  <TextInput
                    style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                    placeholder="Full Name"
                    placeholderTextColor="#9CA3AF"
                    value={name}
                    onChangeText={(text) => {
                      setName(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    autoCapitalize="words"
                  />
                </View>
              </View>

              {/* Email Address */}
              <View style={styles.formGroup}>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E5E7EB',
                    },
                  ]}
                >
                  <Ionicons name="mail-outline" size={18} color={isDark ? '#94A3B8' : '#4B5563'} style={styles.inputPrefixIcon} />
                  <TextInput
                    style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                    placeholder="Email address"
                    placeholderTextColor="#9CA3AF"
                    value={email}
                    onChangeText={(text) => {
                      setEmail(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
              </View>

              {/* Phone Number */}
              <View style={styles.formGroup}>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E5E7EB',
                    },
                  ]}
                >
                  <Ionicons name="call-outline" size={18} color={isDark ? '#94A3B8' : '#4B5563'} style={styles.inputPrefixIcon} />
                  <TextInput
                    style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                    placeholder="Phone Number"
                    placeholderTextColor="#9CA3AF"
                    value={phone}
                    onChangeText={(text) => {
                      setPhone(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    keyboardType="phone-pad"
                  />
                </View>
              </View>

              {/* Password */}
              <View style={styles.formGroup}>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E5E7EB',
                    },
                  ]}
                >
                  <Ionicons name="lock-closed-outline" size={18} color={isDark ? '#94A3B8' : '#4B5563'} style={styles.inputPrefixIcon} />
                  <TextInput
                    style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                    placeholder="Password"
                    placeholderTextColor="#9CA3AF"
                    value={password}
                    onChangeText={(text) => {
                      setPassword(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword(!showPassword)}
                    style={styles.eyeButton}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                      size={20}
                      color="#6B7280"
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Confirm Password */}
              <View style={styles.formGroup}>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E5E7EB',
                    },
                  ]}
                >
                  <Ionicons name="lock-open-outline" size={18} color={isDark ? '#94A3B8' : '#4B5563'} style={styles.inputPrefixIcon} />
                  <TextInput
                    style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                    placeholder="Confirm Password"
                    placeholderTextColor="#9CA3AF"
                    value={confirmPassword}
                    onChangeText={(text) => {
                      setConfirmPassword(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    secureTextEntry={!showConfirmPassword}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={styles.eyeButton}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    <Ionicons
                      name={showConfirmPassword ? 'eye-outline' : 'eye-off-outline'}
                      size={20}
                      color="#6B7280"
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Terms of Service & Privacy Policy Checkbox */}
              <TouchableOpacity
                style={styles.termsRow}
                activeOpacity={0.8}
                onPress={() => {
                  setAcceptedTerms(!acceptedTerms);
                  if (errorMessage) setErrorMessage(null);
                }}
              >
                <View style={[styles.checkbox, acceptedTerms && styles.checkboxChecked]}>
                  {acceptedTerms ? <Ionicons name="checkmark" size={13} color="#FFFFFF" /> : null}
                </View>
                <Text style={[styles.termsText, { color: isDark ? '#CBD5E1' : '#374151' }]}>
                  I agree to the <Text style={styles.termsLink}>Terms of Service</Text> and{' '}
                  <Text
                    style={styles.termsLink}
                    onPress={() =>
                      Linking.openURL('https://hotel-appllication.onrender.com/privacy-policy').catch(() => {})
                    }
                  >
                    Privacy Policy
                  </Text>
                </Text>
              </TouchableOpacity>

              {/* Orange Gradient Create Account Button */}
              <TouchableOpacity
                style={[styles.registerButtonWrap, loading && styles.buttonDisabled]}
                onPress={handleRegister}
                disabled={loading}
                activeOpacity={0.88}
              >
                <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none">
                  <Defs>
                    <LinearGradient id="registerGrad" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0%" stopColor="#FF9900" />
                      <Stop offset="50%" stopColor="#F27600" />
                      <Stop offset="100%" stopColor="#E65B00" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100%" height="100%" rx="26" fill="url(#registerGrad)" />
                </Svg>
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.registerButtonText}>Create Account</Text>
                )}
              </TouchableOpacity>

              {/* Sign In Redirect */}
              <View style={styles.loginRedirectContainer}>
                <Text style={[styles.loginRedirectText, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                  Already have an account?{' '}
                </Text>
                <TouchableOpacity onPress={() => navigation.navigate('Login', { returnTo, bookingState })}>
                  <Text style={styles.loginRedirectLink}>Sign In</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  bottomFlourish: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    transform: [{ rotate: '180deg' }],
  },
  responsiveWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  formSheet: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 34,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 22,
  },
  welcomeTitle: {
    fontSize: 28,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  welcomeSubtitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorBannerText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  formGroup: {
    marginBottom: 14,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    height: 52,
  },
  inputPrefixIcon: {
    marginRight: 12,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    height: '100%',
  },
  eyeButton: {
    padding: 4,
    marginLeft: 6,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: 18,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    backgroundColor: '#FFFFFF',
  },
  checkboxChecked: {
    backgroundColor: '#FF6A00',
    borderColor: '#FF6A00',
  },
  termsText: {
    fontSize: 12.5,
    fontWeight: '500',
    flex: 1,
    lineHeight: 18,
  },
  termsLink: {
    color: '#FF6A00',
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  registerButtonWrap: {
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF6A00',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 4,
  },
  buttonDisabled: {
    opacity: 0.72,
  },
  registerButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  loginRedirectContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  loginRedirectText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  loginRedirectLink: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FF6A00',
  },
});
