import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { mobileApi } from './api';

const FCM_TOKEN_STORAGE_KEY = '@hotelhub_fcm_token';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function configureAndroidNotificationChannels() {
  if (Platform.OS !== 'android') return;

  const channels = [
    {
      id: 'default',
      name: 'General Updates',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: '#FF6A00',
    },
    {
      id: 'bookings',
      name: 'Hotel Bookings & Check-In',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: '#FF6A00',
    },
    {
      id: 'food_orders',
      name: 'Food Orders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: '#FF6A00',
    },
    {
      id: 'payments',
      name: 'Payments & Refunds',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: '#FF6A00',
    },
    {
      id: 'support',
      name: 'Concierge & Support',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200],
      lightColor: '#FF6A00',
    },
  ];

  for (const channel of channels) {
    try {
      await Notifications.setNotificationChannelAsync(channel.id, channel);
    } catch (err) {
      console.warn(`[FCM] Channel setup failed (${channel.id}):`, err?.message || err);
    }
  }
}

export async function registerForNativeFcmToken() {
  if (Platform.OS === 'web') {
    return null;
  }

  await configureAndroidNotificationChannels();

  if (!Device.isDevice) {
    console.log('[FCM] Physical Android/iOS device required for native FCM push token.');
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    console.warn('[FCM] Notification permission not granted.');
    return null;
  }

  try {
    const tokenResult = await Notifications.getDevicePushTokenAsync();
    const fcmToken = tokenResult?.data;
    if (!fcmToken) return null;

    await AsyncStorage.setItem(FCM_TOKEN_STORAGE_KEY, String(fcmToken));

    if (mobileApi.token) {
      await mobileApi.registerNotificationToken({
        token: String(fcmToken),
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        deviceName: Device.modelName || '',
        appVersion: Constants.expoConfig?.version || '1.0.0',
      });
    }

    return String(fcmToken);
  } catch (err) {
    console.warn('[FCM] Failed to get/register native device token:', err?.message || err);
    return null;
  }
}

export function resolveNotificationNavigationTarget(data = {}) {
  const type = String(data?.type || '').toLowerCase();
  const category = String(data?.category || '').toLowerCase();
  const entityType = String(data?.entityType || '').toLowerCase();
  const bookingId = data?.bookingId || (entityType === 'booking' ? data?.entityId : null);
  const foodOrderId = data?.foodOrderId || (entityType === 'food_order' ? data?.entityId : null);

  if (bookingId || category === 'booking' || type.includes('booking') || type.includes('checkin')) {
    if (bookingId) {
      return { screen: 'BookingDetails', params: { bookingId } };
    }
    return { screen: 'MainTabs', params: { screen: 'Bookings' } };
  }

  if (foodOrderId || category === 'food' || type.includes('food')) {
    return { screen: 'MyFoodOrders', params: foodOrderId ? { orderId: foodOrderId } : {} };
  }

  if (category === 'support' || type.includes('support')) {
    return { screen: 'Support', params: {} };
  }

  if (category === 'payment' || category === 'refund') {
    if (bookingId) return { screen: 'BookingDetails', params: { bookingId } };
    if (foodOrderId) return { screen: 'MyFoodOrders', params: { orderId: foodOrderId } };
  }

  return { screen: 'NotificationCenter', params: {} };
}
