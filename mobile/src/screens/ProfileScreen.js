import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Image,
  Platform,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';

export default function ProfileScreen({ navigation }) {
  const { theme, isDark } = useTheme();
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

  const [settings, setSettings] = useState({
    notifications_enabled: true,
    promotional_emails: false,
    language: 'en',
    currency: 'INR',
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

  useEffect(() => {
    const controller = new AbortController();
    fetchProfileData(controller.signal);
    return () => controller.abort();
  }, []);

  const fetchProfileData = async (signal) => {
    setLoading(true);
    try {
      const [profRes, rewRes, memRes, setRes] = await Promise.allSettled([
        mobileApi.getProfile({ signal }),
        mobileApi.getRewards({ signal }),
        mobileApi.getMembership({ signal }),
        mobileApi.getSettings({ signal }),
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

      if (rewRes.status === 'fulfilled' && rewRes.value?.success) {
        setProfile(prev => ({
          ...prev,
          rewardPoints: rewRes.value.rewards?.points_balance ?? 0,
        }));
      }

      if (memRes.status === 'fulfilled' && memRes.value?.success) {
        const mem = memRes.value.membership;
        setProfile(prev => ({
          ...prev,
          membershipTier: mem.membership_tier || prev.membershipTier,
          membershipStartDate: mem.start_date || null,
        }));
      }

      if (setRes.status === 'fulfilled' && setRes.value?.success) {
        setSettings(setRes.value.settings);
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

  const toggleSetting = async (key) => {
    const newSettings = { ...settings, [key]: !settings[key] };
    setSettings(newSettings);
    try {
      await mobileApi.updateSettings(newSettings);
    } catch (e) {
      setSettings(settings);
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

  // Membership & Rewards calculation based on actual API data
  const rawPoints = profile.rewardPoints;
  const numericPoints = typeof rawPoints === 'number' ? rawPoints : 0;
  const currentTier = (profile.membershipTier || 'Member').trim();
  const normalizedTier = currentTier.toUpperCase();

  let nextTierName = 'Gold VIP';
  let targetPoints = 2500;

  if (normalizedTier.includes('VIP') || normalizedTier.includes('PLATINUM')) {
    nextTierName = 'Elite VIP';
    targetPoints = 10000;
  } else if (normalizedTier.includes('GOLD')) {
    nextTierName = 'Platinum VIP';
    targetPoints = 5000;
  } else {
    nextTierName = 'Gold VIP';
    targetPoints = 2500;
  }

  const isTopTier = normalizedTier.includes('VIP') && numericPoints >= targetPoints;
  const pointsToNext = Math.max(0, targetPoints - numericPoints);
  const progressRatio = isTopTier ? 1 : Math.min(1, Math.max(0.08, numericPoints / targetPoints));

  // Member date display (only when real data exists)
  const displayMemberDate = profile.membershipStartDate
    ? `Member since ${new Date(profile.membershipStartDate).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`
    : (profile.memberSince && profile.memberSince !== 'N/A' ? `Member since ${profile.memberSince}` : null);

  const handleRewardsPress = () => {
    Alert.alert(
      `${currentTier.toUpperCase()} Privileges`,
      `Your balance: ${numericPoints.toLocaleString()} points.\n\n` +
      (isTopTier
        ? 'You have achieved our top membership tier with priority upgrades and personalized assistance.'
        : `Earn ${pointsToNext.toLocaleString()} more points with confirmed stays to unlock ${nextTierName}.`)
    );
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
      id: 'offers',
      title: 'Exclusive VIP Offers',
      subtitle: 'Personalized stays & discounts',
      iconName: 'pricetag-outline',
      action: () => navigation.navigate('Offers'),
    },
    {
      id: 'support',
      title: '24/7 Concierge Support',
      subtitle: 'Dedicated priority assistance & desk',
      iconName: 'chatbubbles-outline',
      action: () => navigation.navigate('Support'),
    },
    {
      id: 'rewards',
      title: 'Rewards & Membership',
      subtitle: `${currentTier} tier privileges & benefits`,
      iconName: 'ribbon-outline',
      action: handleRewardsPress,
    },
    {
      id: 'settings',
      title: 'Settings',
      subtitle: 'Push notifications & preferences',
      iconName: 'settings-outline',
      action: () => setSettingsModalVisible(true),
    },
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />

      {/* Screen Header */}
      <View style={[styles.topHeader, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#EDF2F7' }]}>
        <View style={styles.headerTitleRow}>
          <Text style={[styles.topHeaderTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
            My Profile
          </Text>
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
        <View style={[styles.profileCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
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
              <Text style={[styles.userName, { color: isDark ? '#F8FAFC' : '#0C2340' }]} numberOfLines={1}>
                {profile.name === 'N/A' ? 'Guest Patron' : profile.name}
              </Text>
              <Text style={[styles.userEmail, { color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
                {profile.email === 'N/A' ? 'guest@bengalstay.com' : profile.email}
              </Text>

              {/* Membership Tier Pill */}
              <View style={styles.tierPill}>
                <Ionicons name="diamond" size={11} color="#007A8C" style={{ marginRight: 5 }} />
                <Text style={styles.tierPillText}>
                  {currentTier.toUpperCase()} VIP
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Premium Membership & Rewards Card */}
        <View style={[styles.rewardsCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
          <View style={styles.rewardsHeaderRow}>
            <View style={styles.rewardsBadgeRow}>
              <View style={styles.rewardsBadgeIcon}>
                <Ionicons name="ribbon-sharp" size={13} color="#007A8C" />
              </View>
              <Text style={styles.rewardsBadgeLabel}>BENGAL STAY REWARDS</Text>
            </View>
            <View style={styles.tierBadge}>
              <Text style={styles.tierBadgeText}>{currentTier}</Text>
            </View>
          </View>

          <View style={styles.pointsRow}>
            <View>
              <Text style={[styles.pointsLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>LOYALTY BALANCE</Text>
              <Text style={[styles.pointsValue, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                {numericPoints.toLocaleString()}{' '}
                <Text style={styles.pointsSuffix}>Points</Text>
              </Text>
            </View>
            <View style={styles.nextTierCol}>
              <Text style={[styles.nextTierLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>NEXT LEVEL</Text>
              <Text style={styles.nextTierValue}>{nextTierName}</Text>
            </View>
          </View>

          {/* Progress Bar */}
          <View style={[styles.progressTrack, { backgroundColor: isDark ? '#334155' : '#EDF2F7' }]}>
            <View style={[styles.progressFill, { width: `${progressRatio * 100}%` }]} />
          </View>

          <View style={styles.rewardsFooterRow}>
            <Text style={[styles.rewardsFooterText, { color: isDark ? '#94A3B8' : '#64748B' }]}>
              {isTopTier
                ? 'Top VIP tier unlocked'
                : `${pointsToNext.toLocaleString()} points to ${nextTierName}`}
            </Text>
            {displayMemberDate ? (
              <Text style={[styles.rewardsMemberSince, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                {displayMemberDate}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Section Title */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
            ACCOUNT & PREFERENCES
          </Text>
        </View>

        {/* Account Menu Card */}
        <View style={[styles.menuContainer, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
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
                <Text style={[styles.menuTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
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
        <TouchableOpacity
          style={styles.logoutButton}
          activeOpacity={0.8}
          onPress={async () => {
            await mobileApi.logout();
            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
          }}
        >
          <Ionicons name="log-out-outline" size={18} color="#DC2626" style={{ marginRight: 8 }} />
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>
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
              <Text style={[styles.modalTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Personal Information
              </Text>
              <TouchableOpacity onPress={() => setProfileModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalLabel}>FULL NAME</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', color: isDark ? '#F8FAFC' : '#0C2340', borderColor: isDark ? '#334155' : '#E2E8F0' }]}
              value={editProfileForm.name}
              placeholder="Your full name"
              placeholderTextColor="#94A3B8"
              onChangeText={(txt) => setEditProfileForm({ ...editProfileForm, name: txt })}
            />

            <Text style={styles.modalLabel}>PHONE NUMBER</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', color: isDark ? '#F8FAFC' : '#0C2340', borderColor: isDark ? '#334155' : '#E2E8F0' }]}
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
              <Text style={[styles.modalTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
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

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={styles.modalCancelBtn}
                    onPress={() => {
                      if (!photoUploading) {
                        setPendingPhotoAsset(null);
                        setPhotoError(null);
                      }
                    }}
                    disabled={photoUploading}
                  >
                    <Text style={[styles.modalCancelText, { color: isDark ? '#CBD5E1' : '#64748B' }]}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSaveBtn, photoUploading && { opacity: 0.7 }]}
                    onPress={handleSaveProfilePhoto}
                    disabled={photoUploading}
                  >
                    {photoUploading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalSaveText}>Save Photo</Text>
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
                  <Text style={[styles.photoOptionText, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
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
                  <Text style={[styles.photoOptionText, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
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
              <Text style={[styles.modalTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                Settings & Preferences
              </Text>
              <TouchableOpacity onPress={() => setSettingsModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.settingToggleRow, { borderBottomColor: isDark ? '#334155' : '#F1F5F9' }]}
              onPress={() => toggleSetting('notifications_enabled')}
            >
              <View>
                <Text style={[styles.settingToggleText, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>Push Notifications</Text>
                <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>Booking updates & stay alerts</Text>
              </View>
              <View style={[styles.settingTogglePill, settings.notifications_enabled ? styles.togglePillActive : styles.togglePillInactive]}>
                <Text style={[styles.settingStatus, { color: settings.notifications_enabled ? '#FFFFFF' : '#64748B' }]}>
                  {settings.notifications_enabled ? 'ON' : 'OFF'}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.settingToggleRow, { borderBottomColor: isDark ? '#334155' : '#F1F5F9' }]}
              onPress={() => toggleSetting('promotional_emails')}
            >
              <View>
                <Text style={[styles.settingToggleText, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>Promotional Offers</Text>
                <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>Seasonal discounts & VIP perks</Text>
              </View>
              <View style={[styles.settingTogglePill, settings.promotional_emails ? styles.togglePillActive : styles.togglePillInactive]}>
                <Text style={[styles.settingStatus, { color: settings.promotional_emails ? '#FFFFFF' : '#64748B' }]}>
                  {settings.promotional_emails ? 'ON' : 'OFF'}
                </Text>
              </View>
            </TouchableOpacity>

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
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 14,
    paddingBottom: 14,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topHeaderTitle: {
    fontSize: 26,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.4,
  },
  headerEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#E6F4F6',
    borderWidth: 1,
    borderColor: '#CCEBEF',
  },
  headerEditText: {
    color: '#007A8C',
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
    paddingBottom: 120, // Clear fixed bottom tab bar
  },
  // Profile Card
  profileCard: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    shadowColor: '#0C2340',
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
    borderColor: '#007A8C',
  },
  initialsAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#E6F4F6',
    borderWidth: 1.5,
    borderColor: '#CCEBEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#007A8C',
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
    backgroundColor: '#E6F4F6',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#CCEBEF',
  },
  tierPillText: {
    color: '#007A8C',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  // Rewards & Membership Card
  rewardsCard: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    shadowColor: '#0C2340',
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
    backgroundColor: '#E6F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  rewardsBadgeLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#007A8C',
    letterSpacing: 0.8,
  },
  tierBadge: {
    backgroundColor: '#E6F4F6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  tierBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#007A8C',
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
    color: '#007A8C',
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
    color: '#007A8C',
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
    backgroundColor: '#007A8C',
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
    shadowColor: '#0C2340',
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
    backgroundColor: '#E6F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CCEBEF',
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
  logoutText: {
    color: '#DC2626',
    fontSize: 14.5,
    fontWeight: '700',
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
    shadowColor: '#0C2340',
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
    backgroundColor: '#007A8C',
  },
  modalSaveText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  // Setting Toggles
  settingToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  settingToggleText: {
    fontSize: 14,
    fontWeight: '700',
  },
  settingTogglePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
  },
  togglePillActive: {
    backgroundColor: '#007A8C',
  },
  togglePillInactive: {
    backgroundColor: '#E2E8F0',
  },
  settingStatus: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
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
    backgroundColor: '#007A8C',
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
    alignItems: 'center',
    paddingTop: 8,
  },
  photoPreviewCircle: {
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 3,
    borderColor: '#007A8C',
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
    color: '#007A8C',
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
    backgroundColor: '#E6F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoOptionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
  },
});

