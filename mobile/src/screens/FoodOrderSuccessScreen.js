import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';

export default function FoodOrderSuccessScreen({ route, navigation }) {
  const { isDark } = useTheme();
  const order = route.params?.order || {};
  const isRoomBill = order.paymentMethod === 'ROOM_BILL';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconCircle}>
          <Ionicons name="checkmark-circle" size={64} color="#16A34A" />
        </View>

        <Text style={[styles.title, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
          Order Placed!
        </Text>
        <Text style={styles.subtitle}>
          {isRoomBill
            ? `Added to your hotel room bill at ${order.hotelName || 'your stay hotel'}. Payment is due at hotel checkout.`
            : `Your order has been sent to ${order.hotelName || 'the hotel kitchen'}.`}
        </Text>

        <View style={[styles.card, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#EDF2F7' }]}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Order ID</Text>
            <Text style={[styles.detailValue, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              {order.orderId || 'FD-NEW'}
            </Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Order Status</Text>
            <View style={styles.statusPill}>
              <Text style={styles.statusText}>{order.orderStatus || 'Pending'}</Text>
            </View>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Payment Method</Text>
            <Text style={[styles.detailValue, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              {isRoomBill ? 'Add to Room Bill' : 'Razorpay Online'}
            </Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Payment Status</Text>
            <Text style={[styles.detailValue, { color: order.paymentStatus === 'Paid' ? '#16A34A' : '#007A8C' }]}>
              {order.paymentStatus || 'Pending'}
            </Text>
          </View>
          {isRoomBill && order.bookingCode ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Linked Stay</Text>
              <Text style={[styles.detailValue, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
                {order.bookingCode}{order.roomNumber ? ` · ${order.roomNumber}` : ''}
              </Text>
            </View>
          ) : null}
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Order Type</Text>
            <Text style={[styles.detailValue, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
              {order.orderType === 'pickup' ? 'Restaurant Pickup' : 'Room Delivery'}
            </Text>
          </View>
          <View style={[styles.detailRow, { borderBottomWidth: 0, paddingTop: 12 }]}>
            <Text style={[styles.totalLabel, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>Total Amount</Text>
            <Text style={styles.totalValue}>₹{order.totalAmount ?? 0}</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => navigation.replace('MyFoodOrders')}
          activeOpacity={0.9}
        >
          <Ionicons name="receipt-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
          <Text style={styles.primaryButtonText}>View My Food Orders</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.secondaryButton, { borderColor: isDark ? '#334155' : '#E2E8F0' }]}
          onPress={() => navigation.navigate('MainTabs', { screen: 'Home' })}
          activeOpacity={0.85}
        >
          <Text style={[styles.secondaryButtonText, { color: isDark ? '#F8FAFC' : '#0C2340' }]}>
            Back to Home
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: 24,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 32 : 40,
    alignItems: 'center',
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    fontFamily: 'serif',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 24,
  },
  card: {
    width: '100%',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    marginBottom: 24,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  detailLabel: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  detailValue: { fontSize: 14, fontWeight: '700' },
  statusPill: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusText: { fontSize: 12, fontWeight: '800', color: '#B45309' },
  totalLabel: { fontSize: 15, fontWeight: '800' },
  totalValue: { fontSize: 20, fontWeight: '800', color: '#FF6A00' },
  primaryButton: {
    width: '100%',
    backgroundColor: '#FF6A00',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 14,
    marginBottom: 12,
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryButton: {
    width: '100%',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
  },
  secondaryButtonText: { fontSize: 15, fontWeight: '700' },
});
