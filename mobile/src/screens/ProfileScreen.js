import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  StatusBar,
  Image,
  Platform,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';

export default function ProfileScreen({ navigation }) {
  const { theme, isDark, setThemeMode } = useTheme();
  const currentUser = mobileApi.currentUser || {};

  const [profile, setProfile] = useState({
    name: currentUser.name || 'N/A',
    email: currentUser.email || 'N/A',
    phone: currentUser.phone || '',
    avatar: currentUser.avatar || '',
    membershipTier: currentUser.membershipTier || 'Member',
    rewardPoints: currentUser.rewardPoints ?? null,
    memberSince: currentUser.createdAt ? new Date(currentUser.createdAt).getFullYear().toString() : null,
    membershipStartDate: null,
  });

  const [loading, setLoading] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);
  const [editProfileForm, setEditProfileForm] = useState({ name: '', phone: '' });
  const [photoModalVisible, setPhotoModalVisible] = useState(false);
  const [pendingPhotoAsset, setPendingPhotoAsset] = useState(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [photoError, setPhotoError] = useState(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchProfileData(controller.signal);

    const unsubscribe = navigation?.addListener?.('focus', () => {
      fetchProfileData();
    });

    return () => {
      controller.abort();
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [navigation]);

  const fetchProfileData = async (signal) => {
    setLoading(true);
    try {
      await mobileApi.restoreSession();
      if (signal?.aborted) return;

      // Avoid firing protected requests when unauthenticated
      if (!mobileApi.token) {
        setProfile({
          name: 'N/A',
          email: 'N/A',
          phone: '',
          avatar: '',
          membershipTier: 'Member',
          rewardPoints: null,
          memberSince: null,
          membershipStartDate: null,
        });
        return;
      }

      if (mobileApi.currentUser) {
        const cu = mobileApi.currentUser;
        setProfile((prev) => ({
          ...prev,
          name: cu.name || prev.name,
          email: cu.email || prev.email,
          phone: cu.phone || prev.phone,
          avatar: cu.avatar !== undefined ? cu.avatar : prev.avatar,
          membershipTier: cu.membershipTier || prev.membershipTier,
        }));
      }

      const [profRes] = await Promise.allSettled([
        mobileApi.getProfile({ signal }),
      ]);

      if (signal?.aborted) return;

      if (profRes.status === 'fulfilled' && profRes.value?.success) {
        const u = profRes.value.user;
        setProfile(prev => ({
          ...prev,
          name: u.name || prev.name,
          email: u.email || prev.email,
          phone: u.phone || prev.phone,
          avatar: u.avatar || prev.avatar,
          memberSince: u.createdAt ? new Date(u.createdAt).getFullYear().toString() : prev.memberSince,
        }));
      }
    } catch (e) {
      if (e.name === 'AbortError' || e.isCancelled || signal?.aborted) return;
      console.warn('Failed to load profile data:', e);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  const handleUpdateProfile = async () => {
    setLoading(true);
    try {
      const res = await mobileApi.updateProfile({
        name: editProfileForm.name,
        phone: editProfileForm.phone,
      });
      if (res.success) {
        await fetchProfileData();
        setProfileModalVisible(false);
      } else {
        Alert.alert('Error', res.message || 'Failed to update profile');
      }
    } catch (e) {
      Alert.alert('Error', 'An error occurred while updating profile.');
    } finally {
      setLoading(false);
    }
  };

  const fetchPaymentMethods = async () => {
    try {
      const res = await mobileApi.getPaymentMethods();
      Alert.alert('Payment Methods', res.message || 'UPI, NetBanking & Cards managed securely during checkout.');
    } catch (e) {
      Alert.alert('Payment Methods', 'UPI, NetBanking & Cards managed securely during checkout.');
    }
  };

  const openEditModal = () => {
    setEditProfileForm({
      name: profile.name === 'N/A' ? '' : profile.name,
      phone: profile.phone || '',
    });
    setProfileModalVisible(true);
  };

  // Helper to get user initials
  const getInitials = (name) => {
    if (!name || name === 'N/A') return 'BS';
    const clean = name.trim();
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  };

  const hasCustomAvatar = profile.avatar && !profile.avatar.includes('ui-avatars.com') && !avatarError;

  const openPhotoModal = () => {
    if (!mobileApi.token) {
      Alert.alert(
        'Sign In Required',
        'Please sign in to upload or update your profile photo.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign In', onPress: () => navigation.navigate('Login') },
        ]
      );
      return;
    }
    setPendingPhotoAsset(null);
    setPhotoError(null);
    setUploadProgress(0);
    setPhotoModalVisible(true);
  };

  const handlePickFromGallery = async () => {
    try {
      setPhotoError(null);
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        setPhotoError('Gallery permission is required to choose a profile photo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        setPendingPhotoAsset(result.assets[0]);
      }
    } catch (err) {
      setPhotoError(err.message || 'Unable to open gallery.');
    }
  };

  const handleTakePhoto = async () => {
    try {
      setPhotoError(null);
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        setPhotoError('Camera permission is required to take a profile photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        setPendingPhotoAsset(result.assets[0]);
      }
    } catch (err) {
      setPhotoError(err.message || 'Camera is not available on this device.');
    }
  };

  const handleSaveProfilePhoto = async () => {
    if (!pendingPhotoAsset || photoUploading) return;
    try {
      setPhotoUploading(true);
      setPhotoError(null);
      setUploadProgress(10);

      const uploadRes = await mobileApi.uploadProfilePhoto(pendingPhotoAsset, (pct) => {
        setUploadProgress(pct);
      });

      const uploadedUrl = uploadRes?.secure_url || uploadRes?.url;
      if (!uploadedUrl) {
        throw new Error('Upload succeeded but no image URL was returned.');
      }

      const saveRes = await mobileApi.updateProfile({ avatar: uploadedUrl });
      if (!saveRes || !saveRes.success) {
        throw new Error(saveRes?.message || 'Failed to save profile photo.');
      }

      setAvatarError(false);
      setProfile((prev) => ({ ...prev, avatar: uploadedUrl }));
      setPendingPhotoAsset(null);
      setPhotoModalVisible(false);
      Alert.alert('Success', 'Your profile photo has been updated.');
    } catch (err) {
      setPhotoError(err.message || 'Failed to upload profile photo. Please try again.');
    } finally {
      setPhotoUploading(false);
      setUploadProgress(0);
    }
  };

  const handleRemoveProfilePhoto = async () => {
    if (photoUploading) return;
    try {
      setPhotoUploading(true);
      setPhotoError(null);
      const res = await mobileApi.updateProfile({ avatar: '' });
      if (!res || !res.success) {
        throw new Error(res?.message || 'Failed to remove profile photo.');
      }
      setAvatarError(false);
      setProfile((prev) => ({ ...prev, avatar: '' }));
      setPendingPhotoAsset(null);
      setPhotoModalVisible(false);
    } catch (err) {
      setPhotoError(err.message || 'Failed to remove profile photo.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const menuOptions = [
    {
      id: 'personal',
      title: 'Personal Information',
      subtitle: profile.phone ? `${profile.phone} · Edit details` : 'Update your contact details',
      iconName: 'person-outline',
      action: openEditModal,
    },
    {
      id: 'bookings',
      title: 'My Bookings & Stays',
      subtitle: 'Itineraries, vouchers & reservations',
      iconName: 'calendar-outline',
      action: () => navigation.navigate('Bookings'),
    },
    {
      id: 'food_orders',
      title: 'My Food Orders',
      subtitle: 'Track active & past hotel dining orders',
      iconName: 'restaurant-outline',
      action: () => navigation.navigate('MyFoodOrders'),
    },
    {
      id: 'wishlist',
      title: 'Saved Luxury Wishlist',
      subtitle: 'Your curated favorite properties',
      iconName: 'heart-outline',
      action: () => navigation.navigate('Wishlist'),
    },
    {
      id: 'payments',
      title: 'Payment Methods & Cards',
      subtitle: 'UPI, credit/debit cards & billing',
      iconName: 'card-outline',
      action: fetchPaymentMethods,
    },
    {
      id: 'support',
      title: '24/7 Concierge Support',
      subtitle: 'Dedicated priority assistance & desk',
      iconName: 'chatbubbles-outline',
      action: () => navigation.navigate('Support'),
    },
    {
      id: 'settings',
      title: 'Settings',
      subtitle: 'Appearance & theme preferences',
      iconName: 'settings-outline',
      action: () => setSettingsModalVisible(true),
    },
    {
      id: 'privacy',
      title: 'Privacy Policy',
      subtitle: 'Data protection & account privacy',
      iconName: 'shield-checkmark-outline',
      action: () =>
        Linking.openURL('https://hotel-appllication.onrender.com/privacy-policy').catch(() =>
          Alert.alert('Unable to open link', 'Please visit https://hotel-appllication.onrender.com/privacy-policy')
        ),
    },
    ...(mobileApi.token
      ? [
          {
            id: 'delete-account',
            title: isDeletingAccount ? 'Deleting Account...' : 'Delete Account',
            subtitle: 'Permanently delete your account & data',
            iconName: 'trash-outline',
            action: () => {
              if (isDeletingAccount) return;
              Alert.alert(
                'Delete Account Permanently?',
                'This will permanently delete your Bengal Stay profile, wishlist, notifications, and session. Booking/payment records are anonymized and retained only as required by tax law. This cannot be undone.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete Permanently',
                    style: 'destructive',
                    onPress: async () => {
                      if (isDeletingAccount) return;
                      setIsDeletingAccount(true);
                      try {
                        const res = await mobileApi.deleteAccount();
                        Alert.alert(
                          'Account Deleted',
                          res?.message || 'Your Bengal Stay account has been permanently deleted.',
                          [
                            {
                              text: 'OK',
                              onPress: () =>
                                navigation.reset({ index: 0, routes: [{ name: 'Login' }] }),
                            },
                          ],
                          { cancelable: false }
                        );
                      } catch (err) {
                        Alert.alert('Deletion Failed', err?.message || 'Unable to delete account right now.');
                      } finally {
                        setIsDeletingAccount(false);
                      }
                    },
                  },
                ]
              );
            },
          },
        ]
      : []),
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />

      {/* Screen Header */}
      <View style={[styles.topHeader, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#FFE8D6' }]}>
        <View style={styles.headerTitleRow}>
          <View style={styles.headerLeftGroup}>
            <TouchableOpacity
              style={[
                styles.headerBackBtn,
                {
                  backgroundColor: isDark ? '#0F172A' : '#FFF3EB',
                  borderColor: isDark ? '#334155' : '#FFD6BA',
                },
              ]}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              testID="profile-back-button"
              onPress={() => {
                if (navigation?.canGoBack?.()) {
                  navigation.goBack();
                } else {
                  navigation?.navigate?.('Home');
                }
              }}
            >
              <Ionicons
                name="arrow-back"
                size={20}
                color={isDark ? '#F8FAFC' : '#1A1A2E'}
              />
            </TouchableOpacity>
            <Text
              style={[styles.topHeaderTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}
              numberOfLines={1}
            >
              My Profile
            </Text>
          </View>
          <TouchableOpacity
            style={styles.headerEditBtn}
            activeOpacity={0.8}
            onPress={openEditModal}
          >
            <Ionicons name="create-outline" size={17} color="#007A8C" style={{ marginRight: 4 }} />
            <Text style={styles.headerEditText}>Edit</Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.topHeaderSubtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
          Manage your stays, tier privileges and preferences
        </Text>
      </View>

      <ScrollView
        style={styles.container}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Profile Card with Avatar, User Info & Tier Pill */}
        <View style={[styles.profileCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
          <View style={styles.profileHeaderRow}>
            <TouchableOpacity
              onPress={openPhotoModal}
              activeOpacity={0.85}
              style={styles.avatarTouchWrap}
              accessibilityLabel="Update profile photo"
            >
              {hasCustomAvatar ? (
                <Image
                  source={{ uri: profile.avatar }}
                  style={styles.avatarImage}
                  onError={() => setAvatarError(true)}
                />
              ) : (
                <View style={styles.initialsAvatar}>
                  <Text style={styles.initialsText}>{getInitials(profile.name)}</Text>
                </View>
              )}
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={12} color="#FFFFFF" />
              </View>
            </TouchableOpacity>

            <View style={styles.profileInfoCol}>
              <Text style={[styles.userName, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]} numberOfLines={1}>
                {profile.name === 'N/A' ? 'Guest Patron' : profile.name}
              </Text>
              <Text style={[styles.userEmail, { color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
                {profile.email === 'N/A' ? 'guest@bengalstay.com' : profile.email}
              </Text>
            </View>
          </View>
        </View>

        {/* Section Title */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
            ACCOUNT & PREFERENCES
          </Text>
        </View>

        {/* Account Menu Card */}
        <View style={[styles.menuContainer, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
          {menuOptions.map((item, index) => (
            <TouchableOpacity
              key={item.id}
              activeOpacity={0.75}
              style={[
                styles.menuItem,
                index === menuOptions.length - 1 && { borderBottomWidth: 0 },
                { borderBottomColor: isDark ? '#334155' : '#F1F5F9' },
              ]}
              onPress={item.action}
            >
              <View style={styles.iconWrapper}>
                <Ionicons name={item.iconName} size={18} color="#007A8C" />
              </View>

              <View style={styles.menuContentCol}>
                <Text style={[styles.menuTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  {item.title}
                </Text>
                <Text style={[styles.menuSubtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  {item.subtitle}
                </Text>
              </View>

              <Ionicons name="chevron-forward" size={17} color={isDark ? '#64748B' : '#94A3B8'} />
            </TouchableOpacity>
          ))}
        </View>

        {/* Logout Row */}
        <Pressable
          style={({ pressed }) => [
            styles.logoutButton,
            isDark && styles.logoutButtonDark,
            pressed && (isDark ? styles.logoutButtonDarkPressed : styles.logoutButtonPressed),
          ]}
          accessibilityRole="button"
          accessibilityLabel="Log Out"
          onPress={async () => {
            await mobileApi.logout();
            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
          }}
        >
          <Ionicons
            name="log-out-outline"
            size={isDark ? 19 : 18}
            color={isDark ? '#FF5C5C' : '#DC2626'}
            style={{ marginRight: 8 }}
          />
          <Text style={[styles.logoutText, isDark && styles.logoutTextDark]}>Log Out</Text>
        </Pressable>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={profileModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setProfileModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}>
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                Personal Information
              </Text>
              <TouchableOpacity onPress={() => setProfileModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalLabel}>FULL NAME</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', color: isDark ? '#F8FAFC' : '#1A1A2E', borderColor: isDark ? '#334155' : '#E2E8F0' }]}
              value={editProfileForm.name}
              placeholder="Your full name"
              placeholderTextColor="#94A3B8"
              onChangeText={(txt) => setEditProfileForm({ ...editProfileForm, name: txt })}
            />

            <Text style={styles.modalLabel}>PHONE NUMBER</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8', color: isDark ? '#F8FAFC' : '#1A1A2E', borderColor: isDark ? '#334155' : '#E2E8F0' }]}
              value={editProfileForm.phone}
              keyboardType="phone-pad"
              placeholder="+91..."
              placeholderTextColor="#94A3B8"
              onChangeText={(txt) => setEditProfileForm({ ...editProfileForm, phone: txt })}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, { backgroundColor: isDark ? '#334155' : '#F1F5F9' }]}
                onPress={() => setProfileModalVisible(false)}
              >
                <Text style={[styles.modalCancelText, { color: isDark ? '#CBD5E1' : '#64748B' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleUpdateProfile}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Profile Photo Modal (Options + Preview) */}
      <Modal
        visible={photoModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => !photoUploading && setPhotoModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}>
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                {pendingPhotoAsset ? 'Preview Profile Photo' : 'Profile Photo'}
              </Text>
              <TouchableOpacity onPress={() => !photoUploading && setPhotoModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            {photoError ? (
              <View style={styles.photoErrorBox}>
                <Ionicons name="alert-circle-outline" size={16} color="#DC2626" style={{ marginRight: 6 }} />
                <Text style={styles.photoErrorText}>{photoError}</Text>
              </View>
            ) : null}

            {pendingPhotoAsset ? (
              <View style={styles.photoPreviewContainer}>
                <Image source={{ uri: pendingPhotoAsset.uri }} style={styles.photoPreviewCircle} />

                {photoUploading ? (
                  <View style={styles.uploadProgressWrap}>
                    <ActivityIndicator size="small" color="#007A8C" style={{ marginRight: 8 }} />
                    <Text style={styles.uploadProgressText}>Uploading... {uploadProgress}%</Text>
                  </View>
                ) : null}

                <View style={styles.photoModalActions}>
                  <TouchableOpacity
                    style={[
                      styles.photoCancelBtn,
                      { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
                    ]}
                    onPress={() => {
                      if (!photoUploading) {
                        setPendingPhotoAsset(null);
                        setPhotoError(null);
                      }
                    }}
                    disabled={photoUploading}
                    activeOpacity={0.8}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.modalCancelText, { color: isDark ? '#CBD5E1' : '#64748B' }]}
                    >
                      Cancel
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.photoSaveBtn, photoUploading && { opacity: 0.7 }]}
                    onPress={handleSaveProfilePhoto}
                    disabled={photoUploading}
                    activeOpacity={0.85}
                  >
                    {photoUploading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text numberOfLines={1} style={styles.modalSaveText}>
                        Save Photo
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.photoOptionsList}>
                <TouchableOpacity
                  style={[styles.photoOptionRow, { borderBottomColor: isDark ? '#334155' : '#F1F5F9' }]}
                  onPress={handlePickFromGallery}
                  disabled={photoUploading}
                >
                  <View style={styles.photoOptionIcon}>
                    <Ionicons name="images-outline" size={20} color="#007A8C" />
                  </View>
                  <Text style={[styles.photoOptionText, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                    Choose from Gallery
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.photoOptionRow, { borderBottomColor: isDark ? '#334155' : '#F1F5F9' }]}
                  onPress={handleTakePhoto}
                  disabled={photoUploading}
                >
                  <View style={styles.photoOptionIcon}>
                    <Ionicons name="camera-outline" size={20} color="#007A8C" />
                  </View>
                  <Text style={[styles.photoOptionText, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                    Take Photo
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </TouchableOpacity>

                {hasCustomAvatar ? (
                  <TouchableOpacity
                    style={[styles.photoOptionRow, { borderBottomWidth: 0 }]}
                    onPress={handleRemoveProfilePhoto}
                    disabled={photoUploading}
                  >
                    <View style={[styles.photoOptionIcon, { backgroundColor: '#FEF2F2' }]}>
                      <Ionicons name="trash-outline" size={20} color="#DC2626" />
                    </View>
                    <Text style={[styles.photoOptionText, { color: '#DC2626' }]}>
                      Remove Photo
                    </Text>
                    {photoUploading ? <ActivityIndicator size="small" color="#DC2626" /> : null}
                  </TouchableOpacity>
                ) : null}
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Settings Modal */}
      <Modal
        visible={settingsModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSettingsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}>
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                Settings & Preferences
              </Text>
              <TouchableOpacity onPress={() => setSettingsModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <View style={styles.appearanceHeader}>
              <Text style={[styles.appearanceTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                Appearance
              </Text>
              <Text style={[styles.appearanceDesc, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                Choose your preferred app theme.
              </Text>
            </View>

            <View style={styles.themeOptionsRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setThemeMode('light')}
                style={[
                  styles.themeOptionCard,
                  {
                    backgroundColor: !isDark
                      ? '#FFF3EB'
                      : (isDark ? '#0F172A' : '#FFFFFF'),
                    borderColor: !isDark ? '#FF6A00' : (isDark ? '#334155' : '#E2E8F0'),
                  },
                ]}
              >
                <View style={styles.themeOptionTopRow}>
                  <Text style={styles.themeEmoji}>☀️</Text>
                  {!isDark ? (
                    <Ionicons name="checkmark-circle" size={18} color="#FF6A00" />
                  ) : (
                    <View style={[styles.themeRadioEmpty, { borderColor: '#475569' }]} />
                  )}
                </View>
                <Text style={[styles.themeOptionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Light Mode
                </Text>
                <Text style={[styles.themeOptionSub, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  Warm cream & white
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setThemeMode('dark')}
                style={[
                  styles.themeOptionCard,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255, 106, 0, 0.16)'
                      : '#F8FAFC',
                    borderColor: isDark ? '#FF6A00' : '#E2E8F0',
                  },
                ]}
              >
                <View style={styles.themeOptionTopRow}>
                  <Text style={styles.themeEmoji}>🌙</Text>
                  {isDark ? (
                    <Ionicons name="checkmark-circle" size={18} color="#FF6A00" />
                  ) : (
                    <View style={[styles.themeRadioEmpty, { borderColor: '#CBD5E1' }]} />
                  )}
                </View>
                <Text style={[styles.themeOptionTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                  Dark Mode
                </Text>
                <Text style={[styles.themeOptionSub, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                  Deep navy & charcoal
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { flex: 1, marginLeft: 0 }]}
                onPress={() => setSettingsModalVisible(false)}
              >
                <Text style={styles.modalSaveText}>Done</Text>
              </TouchableOpacity>
            </View>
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
  topHeader: {
    paddingTop: 14,
    paddingBottom: 14,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  headerBackBtn: {
    width: 40,
    height: 40,
    minWidth: 40,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  topHeaderTitle: {
    fontSize: 24,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  headerEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#FFF3EB',
    borderWidth: 1,
    borderColor: '#FFD6BA',
  },
  headerEditText: {
    color: '#FF6A00',
    fontSize: 13,
    fontWeight: '700',
  },
  topHeaderSubtitle: {
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
  },
  // Profile Card
  profileCard: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
    marginBottom: 14,
  },
  profileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarImage: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: '#FF6A00',
  },
  initialsAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFF3EB',
    borderWidth: 1.5,
    borderColor: '#FFD6BA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FF6A00',
    letterSpacing: 0.5,
  },
  profileInfoCol: {
    flex: 1,
    marginLeft: 16,
  },
  userName: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  userEmail: {
    fontSize: 13,
    marginTop: 2,
  },
  tierPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#FFF3EB',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#FFD6BA',
  },
  tierPillText: {
    color: '#FF6A00',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  // Rewards & Membership Card
  rewardsCard: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
    marginBottom: 18,
  },
  rewardsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  rewardsBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rewardsBadgeIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFF3EB',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  rewardsBadgeLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FF6A00',
    letterSpacing: 0.8,
  },
  tierBadge: {
    backgroundColor: '#FFF3EB',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  tierBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FF6A00',
  },
  pointsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 12,
  },
  pointsLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  pointsValue: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 2,
  },
  pointsSuffix: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FF6A00',
  },
  nextTierCol: {
    alignItems: 'flex-end',
  },
  nextTierLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  nextTierValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FF6A00',
    marginTop: 2,
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FF6A00',
    borderRadius: 3,
  },
  rewardsFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  rewardsFooterText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  rewardsMemberSince: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  // Section Header
  sectionHeaderRow: {
    paddingHorizontal: 4,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  // Menu Container
  menuContainer: {
    borderRadius: 20,
    paddingHorizontal: 16,
    borderWidth: 1,
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
    marginBottom: 16,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  iconWrapper: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFF3EB',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFD6BA',
  },
  menuContentCol: {
    flex: 1,
    marginLeft: 14,
  },
  menuTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  menuSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  // Logout Button
  logoutButton: {
    flexDirection: 'row',
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoutButtonPressed: {
    backgroundColor: '#FEE2E2',
    opacity: 0.9,
  },
  logoutButtonDark: {
    backgroundColor: '#202938',
    borderColor: '#713B43',
  },
  logoutButtonDarkPressed: {
    backgroundColor: '#283344',
    opacity: 0.9,
  },
  logoutText: {
    color: '#DC2626',
    fontSize: 14.5,
    fontWeight: '700',
  },
  logoutTextDark: {
    color: '#FF6B6B',
  },
  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(12, 35, 64, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 22,
    padding: 22,
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 6,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  modalLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 6,
    letterSpacing: 0.6,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    marginBottom: 14,
  },
  modalActions: {
    flexDirection: 'row',
    marginTop: 14,
    gap: 10,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 12,
  },
  modalCancelText: {
    fontWeight: '700',
    fontSize: 14,
  },
  modalSaveBtn: {
    flex: 1.4,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: '#FF6A00',
  },
  modalSaveText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  // Appearance Theme Selector
  appearanceHeader: {
    marginBottom: 14,
  },
  appearanceTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  appearanceDesc: {
    fontSize: 12.5,
    marginTop: 3,
  },
  themeOptionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
  },
  themeOptionCard: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
  },
  themeOptionTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  themeEmoji: {
    fontSize: 20,
  },
  themeRadioEmpty: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
  },
  themeOptionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  themeOptionSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  avatarTouchWrap: {
    position: 'relative',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FF6A00',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
  },
  photoErrorText: {
    flex: 1,
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '600',
  },
  photoPreviewContainer: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 8,
  },
  photoModalActions: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
    marginTop: 14,
  },
  photoCancelBtn: {
    minWidth: 84,
    height: 46,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoSaveBtn: {
    minWidth: 124,
    flexShrink: 0,
    height: 46,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: '#FF6A00',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoPreviewCircle: {
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 3,
    borderColor: '#FF6A00',
    marginBottom: 16,
  },
  uploadProgressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  uploadProgressText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FF6A00',
  },
  photoOptionsList: {
    marginTop: 4,
  },
  photoOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  photoOptionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFF3EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoOptionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
  },
});

