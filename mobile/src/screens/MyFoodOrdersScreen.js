import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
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

export default function MyFoodOrdersScreen({ navigation }) {
  const { isDark } = useTheme();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetchOrders = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      if (!mobileApi.token) {
        setOrders([]);
        setError('Please sign in to view your food orders.');
        return;
      }

      const res = await mobileApi.getMyFoodOrders();
      if (res && res.success) {
        setOrders(Array.isArray(res.orders) ? res.orders : []);
      } else {
        throw new Error(res?.message || 'Unable to load food orders.');
      }
    } catch (err) {
      const msg = err.status ? `HTTP ${err.status}: ${err.message}` : (err.message || 'Unable to load food orders.');
      setError(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
    const unsubscribe = navigation.addListener('focus', () => fetchOrders());
    return unsubscribe;
  }, [navigation, fetchOrders]);

  const renderOrder = ({ item }) => {
    const statusStyle = STATUS_COLORS[item.orderStatus] || STATUS_COLORS.Pending;
    const dateStr = item.createdAt ? new Date(item.createdAt).toLocaleString('en-IN') : '';

    return (
      <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.orderId, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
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

        <View style={[styles.cardFooter, { borderTopColor: isDark ? '#334155' : '#F1F5F9' }]}>
          <Text style={styles.dateText}>{dateStr}</Text>
          <Text style={styles.totalText}>₹{item.totalAmount}</Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <View style={[styles.header, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderBottomColor: isDark ? '#334155' : '#EDF2F7' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color={isDark ? '#F8FAFC' : '#0C2340'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
          My Food Orders
        </Text>
        <View style={{ width: 38 }} />
      </View>

      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#007A8C" />
          <Text style={styles.mutedText}>Loading your food orders...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={38} color="#D9531E" />
          <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
            Could not load orders
          </Text>
          <Text style={styles.mutedText}>{error}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => (!mobileApi.token ? navigation.navigate('Login') : fetchOrders())}
          >
            <Text style={styles.retryBtnText}>{!mobileApi.token ? 'Sign In' : 'Retry'}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item) => String(item.orderId || item._id)}
          renderItem={renderOrder}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchOrders(true)} tintColor="#007A8C" />}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Ionicons name="restaurant-outline" size={44} color="#94A3B8" />
              <Text style={[styles.emptyTitle, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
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
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '800', fontFamily: 'serif' },
  listContent: { padding: 16, gap: 12, flexGrow: 1 },
  card: { borderRadius: 16, padding: 16, borderWidth: 1 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  orderId: { fontSize: 15, fontWeight: '800' },
  hotelName: { fontSize: 12, fontWeight: '600', color: '#007A8C', marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  statusText: { fontSize: 11, fontWeight: '800' },
  itemsList: { gap: 4, marginBottom: 10 },
  itemLine: { fontSize: 13 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTopWidth: 1 },
  dateText: { fontSize: 11, color: '#64748B' },
  totalText: { fontSize: 16, fontWeight: '800', color: '#007A8C' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginTop: 12, marginBottom: 4 },
  mutedText: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 6 },
  retryBtn: { marginTop: 14, backgroundColor: '#007A8C', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 },
  retryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
