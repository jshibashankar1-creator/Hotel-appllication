import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useNotifications } from '../context/NotificationContext';
import { resolveNotificationNavigationTarget } from '../services/pushNotifications';
import { mobileApi } from '../services/api';

function getCategoryMeta(category, isDark) {
  switch (String(category || '').toLowerCase()) {
    case 'booking':
      return {
        icon: 'bed-outline',
        bg: isDark ? 'rgba(255, 106, 0, 0.16)' : '#FFF3EB',
        color: '#FF6A00',
      };
    case 'food':
      return {
        icon: 'restaurant-outline',
        bg: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
        color: '#F59E0B',
      };
    case 'payment':
    case 'refund':
      return {
        icon: 'card-outline',
        bg: isDark ? 'rgba(34, 197, 94, 0.16)' : '#DCFCE7',
        color: isDark ? '#4ADE80' : '#16A34A',
      };
    case 'support':
      return {
        icon: 'headset-outline',
        bg: isDark ? 'rgba(99, 102, 241, 0.18)' : '#EEF2FF',
        color: '#6366F1',
      };
    default:
      return {
        icon: 'notifications-outline',
        bg: isDark ? 'rgba(148, 163, 184, 0.16)' : '#F1F5F9',
        color: isDark ? '#CBD5E1' : '#475569',
      };
  }
}

function formatTimeAgo(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function NotificationCenterScreen({ navigation }) {
  const { isDark } = useTheme();
  const {
    notifications,
    unreadCount,
    loading,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();

  useEffect(() => {
    refreshNotifications();
    const unsub = navigation?.addListener?.('focus', () => {
      refreshNotifications({ silent: true });
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [navigation, refreshNotifications]);

  const handleOpenNotification = (item) => {
    if (!item.is_read) {
      markAsRead(item.id);
    }
    const target = resolveNotificationNavigationTarget({
      ...(item.data || {}),
      type: item.type,
      category: item.category,
      entityType: item.entity_type,
      entityId: item.entity_id,
    });
    if (target?.screen && target.screen !== 'NotificationCenter') {
      navigation.navigate(target.screen, target.params || {});
    }
  };

  const bgMain = isDark ? '#0F1115' : '#FFFBF8';
  const surface = isDark ? '#181C24' : '#FFFFFF';
  const borderCol = isDark ? '#2A303A' : '#FFE8D6';
  const textPrimary = isDark ? '#F8FAFC' : '#1A1A2E';
  const textMuted = isDark ? '#94A3B8' : '#64748B';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: bgMain }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={surface}
      />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: surface, borderBottomColor: borderCol }]}>
        <TouchableOpacity
          style={[
            styles.backBtn,
            {
              backgroundColor: isDark ? '#11151C' : '#FFF3EB',
              borderColor: isDark ? '#2A303A' : '#FFD6BA',
            },
          ]}
          activeOpacity={0.8}
          onPress={() => {
            if (navigation?.canGoBack?.()) navigation.goBack();
            else navigation.navigate('MainTabs', { screen: 'Home' });
          }}
        >
          <Ionicons name="arrow-back" size={20} color={textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={styles.titleRow}>
            <Text style={[styles.headerTitle, { color: textPrimary }]}>Notifications</Text>
            {unreadCount > 0 ? (
              <View style={styles.unreadPill}>
                <Text style={styles.unreadPillText}>{unreadCount} new</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.headerSub, { color: textMuted }]}>
            Booking, dining & concierge alerts
          </Text>
        </View>
        {unreadCount > 0 ? (
          <TouchableOpacity style={styles.markAllBtn} onPress={markAllAsRead}>
            <Text style={styles.markAllText}>Read all</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {!mobileApi.token ? (
        <View style={styles.centerBox}>
          <Ionicons name="lock-closed-outline" size={38} color="#FF6A00" />
          <Text style={[styles.emptyTitle, { color: textPrimary }]}>Sign in to view notifications</Text>
          <Text style={[styles.emptySub, { color: textMuted }]}>
            Receive real-time updates on your hotel stays, food orders, and payments.
          </Text>
          <TouchableOpacity
            style={styles.signInBtn}
            onPress={() => navigation.navigate('Login')}
          >
            <Text style={styles.signInBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      ) : loading && notifications.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#FF6A00" />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const meta = getCategoryMeta(item.category, isDark);
            return (
              <TouchableOpacity
                style={[
                  styles.card,
                  {
                    backgroundColor: item.is_read
                      ? surface
                      : isDark
                      ? '#1F2532'
                      : '#FFF8F3',
                    borderColor: item.is_read
                      ? borderCol
                      : isDark
                      ? '#FF6A00'
                      : '#FFD6BA',
                  },
                ]}
                activeOpacity={0.85}
                onPress={() => handleOpenNotification(item)}
              >
                <View style={[styles.iconBox, { backgroundColor: meta.bg }]}>
                  <Ionicons name={meta.icon} size={20} color={meta.color} />
                </View>

                <View style={styles.cardBody}>
                  <View style={styles.cardTopRow}>
                    <Text style={[styles.cardTitle, { color: textPrimary }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={[styles.cardTime, { color: textMuted }]}>
                      {formatTimeAgo(item.created_at || item.createdAt)}
                    </Text>
                  </View>
                  <Text style={[styles.cardMessage, { color: textMuted }]} numberOfLines={3}>
                    {item.body}
                  </Text>
                </View>

                <View style={styles.cardActions}>
                  {!item.is_read ? <View style={styles.unreadDot} /> : null}
                  <TouchableOpacity
                    style={styles.deleteBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={() => deleteNotification(item.id)}
                  >
                    <Ionicons name="trash-outline" size={16} color={textMuted} />
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <View style={[styles.emptyIconCircle, { backgroundColor: isDark ? '#181C24' : '#FFF3EB' }]}>
                <Ionicons name="notifications-off-outline" size={28} color="#FF6A00" />
              </View>
              <Text style={[styles.emptyTitle, { color: textPrimary }]}>You're all caught up</Text>
              <Text style={[styles.emptySub, { color: textMuted }]}>
                Alerts for bookings, food orders, and payments will appear here.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 10 : 12,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerCenter: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    fontFamily: 'serif',
  },
  unreadPill: {
    backgroundColor: '#FF6A00',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  unreadPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  headerSub: { fontSize: 12, marginTop: 2 },
  markAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FFF3EB',
  },
  markAllText: {
    color: '#FF6A00',
    fontSize: 12,
    fontWeight: '700',
  },
  listContent: { padding: 16, paddingBottom: 40, flexGrow: 1 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardBody: { flex: 1 },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
    gap: 8,
  },
  cardTitle: { fontSize: 14.5, fontWeight: '700', flex: 1 },
  cardTime: { fontSize: 11 },
  cardMessage: { fontSize: 13, lineHeight: 18 },
  cardActions: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginLeft: 8,
    minHeight: 38,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FF6A00',
    marginBottom: 8,
  },
  deleteBtn: { padding: 4 },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    minHeight: 320,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', marginTop: 8, marginBottom: 6 },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  signInBtn: {
    marginTop: 16,
    backgroundColor: '#FF6A00',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 14,
  },
  signInBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
});
