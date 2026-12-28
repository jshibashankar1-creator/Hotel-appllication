import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  StatusBar,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';

const STATUS_COLORS = {
  Pending: { bg: '#FEF3C7', text: '#B45309' },
  Accepted: { bg: '#DBEAFE', text: '#1D4ED8' },
  Preparing: { bg: '#EDE9FE', text: '#6D28D9' },
  Ready: { bg: '#DCFCE7', text: '#15803D' },
  Completed: { bg: '#DCFCE7', text: '#166534' },
  Cancelled: { bg: '#FEE2E2', text: '#B91C1C' },
};

function formatOrderFetchError(err) {
  if (!err) return 'Unable to load food orders.';
  if (err.isTimeout || err.name === 'TimeoutError') {
    return 'Request timed out. The server may be waking up — please tap Retry.';
  }
  if (err.status === 401) {
    return 'Session expired or not signed in. Please sign in to view your food orders.';
  }
  if (err.status === 403) {
    return err.message || 'You are not authorized to view these food orders.';
  }
  if (err.status === 404) {
    return `Food orders endpoint not found (HTTP 404): ${err.message}`;
  }
  if (err.status >= 500) {
    return `Server error (HTTP ${err.status}): ${err.message || 'Please try again shortly.'}`;
  }
  return err.status ? `HTTP ${err.status}: ${err.message}` : (err.message || 'Unable to load food orders.');
}

export default function MyFoodOrdersScreen({ navigation }) {
  const { isDark } = useTheme();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [errorStatus, setErrorStatus] = useState(null);
  const hasLoadedOnceRef = useRef(false);

  const fetchOrders = useCallback(async ({ isRefresh = false, signal } = {}) => {
    try {
      if (isRefresh) setRefreshing(true);
      else if (!hasLoadedOnceRef.current) setLoading(true);
      setError(null);
      setErrorStatus(null);

      if (!mobileApi.token) {
        setOrders([]);
        setErrorStatus(401);
        setError('Please sign in to view your food orders.');
        return;
      }

      const res = await mobileApi.getMyFoodOrders({ signal });
      if (signal?.aborted) return;

      if (res && res.success && Array.isArray(res.orders)) {
        hasLoadedOnceRef.current = true;
        setOrders(res.orders);
      } else {
        throw new Error(res?.message || 'Unexpected response format from food orders API.');
      }
    } catch (err) {
      if (err.name === 'AbortError' || err.isCancelled || signal?.aborted) return;
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn(
          '[MyFoodOrders] Fetch failed:',
          { status: err.status || 'NETWORK', message: err.message }
        );
      }
      setErrorStatus(err.status || null);
      setError(formatOrderFetchError(err));
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      fetchOrders({ signal: controller.signal });
      return () => controller.abort();
    }, [fetchOrders])
  );

  const canGoBack = navigation.canGoBack();

  const renderOrder = ({ item }) => {
    const statusStyle = STATUS_COLORS[item.orderStatus] || STATUS_COLORS.Pending;
    const dateStr = item.createdAt ? new Date(item.createdAt).toLocaleString('en-IN') : '';
    const isRoomBill = item.paymentMethod === 'ROOM_BILL';

    return (
      <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#FFE8D6' }]}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.orderId, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
              {item.orderId}
            </Text>
            <Text style={styles.hotelName}>{item.hotelName}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
            <Text style={[styles.statusText, { color: statusStyle.text }]}>{item.orderStatus}</Text>
          </View>
        </View>

        <View style={styles.itemsList}>
          {(item.items || []).map((entry, idx) => (
            <Text key={idx} style={[styles.itemLine, { color: isDark ? '#CBD5E1' : '#475569' }]}>
              {entry.quantity}× {entry.name} — ₹{entry.subtotal}
            </Text>
          ))}
        </View>

        <View style={styles.paymentMetaRow}>
          <View style={[styles.paymentChip, { backgroundColor: isRoomBill ? '#E0F2FE' : '#DCFCE7' }]}>
            <Ionicons
              name={isRoomBill ? 'receipt-outline' : 'card-outline'}
              size={12}
              color={isRoomBill ? '#FF6A00' : '#15803D'}
              style={{ marginRight: 4 }}
            />
            <Text style={[styles.paymentChipText, { color: isRoomBill ? '#FF6A00' : '#15803D' }]}>
              {isRoomBill ? 'Room Bill' : 'Razorpay'} · {item.paymentStatus || 'Pending'}
            </Text>
          </View>
        </View>

        {isRoomBill ? (
          <Text style={styles.roomBillNotice}>
            Added to your hotel room bill. Payment is due at hotel checkout.
          </Text>
        ) : null}

        <View style={[styles.cardFooter, { borderTopColor: isDark ? '#334155' : '#F1F5F9' }]}>
          <Text style={styles.dateText}>{dateStr}</Text>
          <Text style={styles.totalText}>₹{item.totalAmount}</Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#FFFBF8' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <View style={[styles.header, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#FFE8D6' }]}>
        {canGoBack ? (
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color={isDark ? '#F8FAFC' : '#1A1A2E'} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 38 }} />
        )}
        <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
          My Food Orders
        </Text>
        <TouchableOpacity
          onPress={() => fetchOrders({ isRefresh: true })}
          style={styles.backBtn}
          accessibilityLabel="Refresh orders"
        >
          <Ionicons name="refresh-outline" size={20} color="#FF6A00" />
        </TouchableOpacity>
      </View>

      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#007A8C" />
          <Text style={styles.mutedText}>Loading your food orders...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={38} color="#E65C00" />
          <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
            Could not load orders
          </Text>
          <Text style={styles.mutedText}>{error}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => (errorStatus === 401 || !mobileApi.token ? navigation.navigate('Login') : fetchOrders())}
          >
            <Text style={styles.retryBtnText}>
              {errorStatus === 401 || !mobileApi.token ? 'Sign In' : 'Retry'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item) => String(item.orderId || item._id)}
          renderItem={renderOrder}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchOrders({ isRefresh: true })}
              tintColor="#007A8C"
            />
          }
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Ionicons name="restaurant-outline" size={44} color="#94A3B8" />
              <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#1A1A2E' }]}>
                No food orders yet
              </Text>
              <Text style={styles.mutedText}>
                Order dishes from the Food tab to track them here.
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
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '800', fontFamily: 'serif' },
  listContent: { padding: 16, paddingBottom: 100, gap: 12, flexGrow: 1 },
  card: { borderRadius: 16, padding: 16, borderWidth: 1 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  orderId: { fontSize: 15, fontWeight: '800' },
  hotelName: { fontSize: 12, fontWeight: '600', color: '#FF6A00', marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  statusText: { fontSize: 11, fontWeight: '800' },
  itemsList: { gap: 4, marginBottom: 10 },
  itemLine: { fontSize: 13 },
  paymentMetaRow: { flexDirection: 'row', marginBottom: 8 },
  paymentChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  paymentChipText: { fontSize: 11, fontWeight: '700' },
  roomBillNotice: { fontSize: 12, color: '#FF6A00', fontWeight: '600', marginBottom: 10 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTopWidth: 1 },
  dateText: { fontSize: 11, color: '#64748B' },
  totalText: { fontSize: 16, fontWeight: '800', color: '#FF6A00' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginTop: 12, marginBottom: 4 },
  mutedText: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 6 },
  retryBtn: { marginTop: 14, backgroundColor: '#FF6A00', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 },
  retryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
