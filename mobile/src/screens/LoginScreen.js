import React, { useState, useEffect } from 'react';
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
  Modal,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { useNotifications } from '../context/NotificationContext';
import { useWishlist } from '../context/WishlistContext';
import { mobileApi } from '../services/api';
import { BengalCornerFlourish } from '../components/BengalMotifs';
import AuthHeroBanner from '../components/AuthHeroBanner';

const REMEMBER_EMAIL_KEY = '@bengal_stay_remembered_email';

export default function LoginScreen({ route, navigation }) {
  const returnTo = route.params?.returnTo;
  const bookingState = route.params?.bookingState;
  const { isDark } = useTheme();
  const { refreshNotifications, syncPushToken } = useNotifications();
  const { refreshWishlist } = useWishlist();
  const { height: windowHeight } = useWindowDimensions();
  const heroHeight = Math.min(280, Math.max(220, Math.round(windowHeight * 0.30)));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  // Forgot Password modal state
  const [forgotModalVisible, setForgotModalVisible] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStatus, setForgotStatus] = useState(null);

  const canGoBack = navigation.canGoBack();
  const pageBg = isDark ? '#0F172A' : '#FFF8F0';

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(REMEMBER_EMAIL_KEY)
      .then((saved) => {
        if (mounted && saved) {
          setEmail(saved);
          setRememberMe(true);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setErrorMessage('Please enter both email address and password.');
      return;
    }

    try {
      setLoading(true);
      setErrorMessage(null);
      await mobileApi.login(email.trim(), password);
      refreshWishlist({ silent: true });
      refreshNotifications({ silent: true });
      syncPushToken();

      if (rememberMe) {
        await AsyncStorage.setItem(REMEMBER_EMAIL_KEY, email.trim()).catch(() => {});
      } else {
        await AsyncStorage.removeItem(REMEMBER_EMAIL_KEY).catch(() => {});
      }

      if (returnTo) {
        navigation.replace(returnTo, bookingState);
      } else {
        navigation.replace('MainTabs');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid email or password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenForgotPassword = () => {
    setForgotEmail(email.trim());
    setForgotStatus(null);
    setForgotModalVisible(true);
  };

  const handleSendResetLink = () => {
    if (!forgotEmail.trim() || !forgotEmail.includes('@')) {
      setForgotStatus({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    setForgotStatus({
      type: 'success',
      text: `Password reset instructions have been sent to ${forgotEmail.trim()} if an account exists.`,
    });
  };

  const isFormValid = Boolean(email.trim() && password.trim());

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: pageBg }]} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={pageBg}
        translucent={false}
      />

      {/* Subtle corner heritage flourish */}
      <View style={[styles.bottomFlourish, { pointerEvents: 'none' }]}>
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
              gradientPrefix="loginHero"
            />

            {/* Main Form Body */}
            <View style={styles.formBody}>
              {/* Greeting Header */}
              <View style={styles.headerSection}>
                <Text style={[styles.welcomeTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Welcome back
                </Text>
                <Text style={[styles.welcomeSubtitle, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                  Sign in to continue your stay
                </Text>
              </View>

              {errorMessage ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle-outline" size={18} color="#DC2626" style={{ marginRight: 8 }} />
                  <Text style={styles.errorBannerText}>{errorMessage}</Text>
                </View>
              ) : null}

              {/* Email Address */}
              <View style={styles.formGroup}>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E5E7EB',
                    },
                  ]}
                >
                  <Ionicons name="mail-outline" size={19} color={isDark ? '#94A3B8' : '#4B5563'} style={styles.inputPrefixIcon} />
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

              {/* Password */}
              <View style={styles.formGroup}>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E5E7EB',
                    },
                  ]}
                >
                  <Ionicons name="lock-closed-outline" size={19} color={isDark ? '#94A3B8' : '#4B5563'} style={styles.inputPrefixIcon} />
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

              {/* Remember Me & Forgot Password Row */}
              <View style={styles.optionsRow}>
                <TouchableOpacity
                  style={styles.rememberRow}
                  activeOpacity={0.8}
                  onPress={() => setRememberMe(!rememberMe)}
                >
                  <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                    {rememberMe ? <Ionicons name="checkmark" size={13} color="#FFFFFF" /> : null}
                  </View>
                  <Text style={[styles.rememberText, { color: isDark ? '#CBD5E1' : '#374151' }]}>
                    Remember me
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={handleOpenForgotPassword} activeOpacity={0.75}>
                  <Text style={styles.forgotLink}>Forgot Password?</Text>
                </TouchableOpacity>
              </View>

              {/* Orange Gradient Sign In Button */}
              <TouchableOpacity
                style={[styles.signInButtonWrap, loading && styles.buttonDisabled]}
                onPress={handleLogin}
                disabled={loading}
                activeOpacity={0.88}
              >
                <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none">
                  <Defs>
                    <LinearGradient id="signInGrad" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0%" stopColor="#FF9900" />
                      <Stop offset="50%" stopColor="#F27600" />
                      <Stop offset="100%" stopColor="#E65B00" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100%" height="100%" rx="26" fill="url(#signInGrad)" />
                </Svg>
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <View style={styles.buttonContentRow}>
                    <Text style={styles.signInButtonText}>Sign In</Text>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 8 }} />
                  </View>
                )}
              </TouchableOpacity>

              {/* Sign Up Redirect */}
              <View style={styles.registerContainer}>
                <Text style={[styles.registerText, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                  Don't have an account?{' '}
                </Text>
                <TouchableOpacity onPress={() => navigation.navigate('Register', { returnTo, bookingState })}>
                  <Text style={styles.registerLink}>Sign Up</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>

      {/* Forgot Password Modal */}
      <Modal
        visible={forgotModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setForgotModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                Reset Password
              </Text>
              <TouchableOpacity onPress={() => setForgotModalVisible(false)}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            </View>
            <Text style={[styles.modalDesc, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
              Enter your registered email address to receive password reset instructions.
            </Text>
            <View
              style={[
                styles.inputBox,
                {
                  backgroundColor: isDark ? '#0F172A' : '#FFFBF8',
                  borderColor: isDark ? '#334155' : '#FFD6BA',
                  marginBottom: 12,
                },
              ]}
            >
              <Ionicons name="mail-outline" size={18} color="#FF6A00" style={styles.inputPrefixIcon} />
              <TextInput
                style={[styles.textInput, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
                placeholder="Email address"
                placeholderTextColor="#9CA3AF"
                value={forgotEmail}
                onChangeText={setForgotEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
            {forgotStatus ? (
              <Text
                style={[
                  styles.forgotStatusText,
                  { color: forgotStatus.type === 'error' ? '#DC2626' : '#16A34A' },
                ]}
              >
                {forgotStatus.text}
              </Text>
            ) : null}
            <TouchableOpacity style={styles.modalPrimaryBtn} onPress={handleSendResetLink} activeOpacity={0.85}>
              <Text style={styles.modalPrimaryBtnText}>Send Reset Link</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
    paddingBottom: 28,
  },
  formBody: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 10,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 26,
  },
  welcomeTitle: {
    fontSize: 32,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  welcomeSubtitle: {
    fontSize: 14.5,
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
    marginBottom: 16,
  },
  errorBannerText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  formGroup: {
    marginBottom: 16,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    height: 54,
    ...Platform.select({
      web: {
        boxShadow: '0 2px 6px rgba(26, 26, 46, 0.04)',
      },
      ios: {
        shadowColor: '#1A1A2E',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 6,
      },
      android: {
        elevation: 1,
      },
    }),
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
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    marginBottom: 22,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  rememberText: {
    fontSize: 13,
    fontWeight: '500',
  },
  forgotLink: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FF6A00',
  },
  signInButtonWrap: {
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        boxShadow: '0 5px 10px rgba(255, 106, 0, 0.28)',
      },
      default: {
        shadowColor: '#FF6A00',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.28,
        shadowRadius: 10,
        elevation: 4,
      },
    }),
  },
  buttonDisabled: {
    opacity: 0.72,
  },
  buttonContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  registerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 26,
  },
  registerText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  registerLink: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FF6A00',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'serif',
  },
  modalDesc: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  forgotStatusText: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 12,
  },
  modalPrimaryBtn: {
    backgroundColor: '#FF6A00',
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
});
