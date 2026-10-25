import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';
import { OrdersTabIcon } from './BengalMotifs';

export function TabIcon({ name, focused, color, size = 24 }) {
  const activeColor = '#087F8C';
  const inactiveColor = '#64748B';
  const iconColor = color || (focused ? activeColor : inactiveColor);

  if (name === 'Home') {
    return (
      <View style={styles.iconContainer}>
        <Ionicons name={focused ? 'home' : 'home-outline'} size={size} color={iconColor} />
      </View>
    );
  }

  if (name === 'Explore') {
    return (
      <View style={styles.iconContainer}>
        <Ionicons name={focused ? 'compass' : 'compass-outline'} size={size + 2} color={iconColor} />
      </View>
    );
  }

  if (name === 'Bookings') {
    return (
      <View style={styles.iconContainer}>
        <Ionicons name={focused ? 'calendar' : 'calendar-outline'} size={size} color={iconColor} />
      </View>
    );
  }

  if (name === 'Deals') {
    return (
      <View style={styles.iconContainer}>
        <OrdersTabIcon color={iconColor} size={size + 2} />
      </View>
    );
  }

  if (name === 'Profile') {
    return (
      <View style={styles.iconContainer}>
        <Ionicons name={focused ? 'person' : 'person-outline'} size={size} color={iconColor} />
      </View>
    );
  }

  return (
    <View style={styles.iconContainer}>
      <Ionicons name="ellipse-outline" size={size} color={iconColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  iconContainer: {
    width: 36,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Platform.OS === 'ios' ? 4 : 0,
  },
});


