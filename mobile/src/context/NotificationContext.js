import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { mobileApi } from '../services/api';
import {
  registerForNativeFcmToken,
  resolveNotificationNavigationTarget,
} from '../services/pushNotifications';

const NotificationContext = createContext({
  notifications: [],
  unreadCount: 0,
  loading: false,
  refreshNotifications: async () => {},
  markAsRead: async () => {},
  markAllAsRead: async () => {},
  deleteNotification: async () => {},
  syncPushToken: async () => {},
});

export function NotificationProvider({ children, navigationRef }) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const refreshNotifications = useCallback(async ({ silent = false } = {}) => {
    if (!mobileApi.token) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const res = await mobileApi.getNotifications(50);
      if (res?.success) {
        const list = Array.isArray(res.notifications) ? res.notifications : [];
        setNotifications(list);
        setUnreadCount(
          typeof res.unreadCount === 'number'
            ? res.unreadCount
            : list.filter((n) => !n.is_read).length
        );
      }
    } catch (err) {
      if (err?.status === 401) {
        setNotifications([]);
        setUnreadCount(0);
      } else {
        console.warn('[Notifications] Refresh warning:', err?.message || err);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const syncPushToken = useCallback(async () => {
    if (!mobileApi.token) return null;
    return registerForNativeFcmToken();
  }, []);

  const markAsRead = useCallback(async (id) => {
    if (!id) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await mobileApi.markNotificationRead(id);
    } catch (err) {
      refreshNotifications({ silent: true });
    }
  }, [refreshNotifications]);

  const markAllAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await mobileApi.markAllNotificationsRead();
    } catch (err) {
      refreshNotifications({ silent: true });
    }
  }, [refreshNotifications]);

  const deleteNotification = useCallback(async (id) => {
    if (!id) return;
    setNotifications((prev) => {
      const target = prev.find((n) => n.id === id);
      if (target && !target.is_read) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      return prev.filter((n) => n.id !== id);
    });
    try {
      await mobileApi.deleteNotification(id);
    } catch (err) {
      refreshNotifications({ silent: true });
    }
  }, [refreshNotifications]);

  const handleNotificationNavigation = useCallback(
    async (data) => {
      if (!data) return;
      if (data.notificationId && mobileApi.token) {
        markAsRead(data.notificationId);
      }
      const target = resolveNotificationNavigationTarget(data);
      const nav = navigationRef?.current;
      if (nav?.isReady?.() && target?.screen) {
        nav.navigate(target.screen, target.params || {});
      }
    },
    [markAsRead, navigationRef]
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;

    // Foreground notification received
    const receivedSub = Notifications.addNotificationReceivedListener(() => {
      refreshNotifications({ silent: true });
    });

    // Background or foreground notification tapped
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response?.notification?.request?.content?.data || {};
      handleNotificationNavigation(data);
    });

    // Token refresh listener
    const tokenSub = Notifications.addPushTokenListener(async (tokenObj) => {
      const nextToken = tokenObj?.data;
      if (!nextToken || !mobileApi.token) return;
      try {
        await AsyncStorage.setItem('@hotelhub_fcm_token', String(nextToken));
        await mobileApi.registerNotificationToken({
          token: String(nextToken),
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
          deviceName: Device.modelName || '',
          appVersion: Constants.expoConfig?.version || '1.0.0',
        });
      } catch (_) {}
    });

    // Cold start (app was closed when user tapped notification)
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          const data = response?.notification?.request?.content?.data || {};
          setTimeout(() => handleNotificationNavigation(data), 450);
        }
      })
      .catch(() => {});

    return () => {
      receivedSub?.remove?.();
      responseSub?.remove?.();
      tokenSub?.remove?.();
    };
  }, [refreshNotifications, handleNotificationNavigation]);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        syncPushToken,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
