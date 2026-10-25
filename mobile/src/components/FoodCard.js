import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function FoodCard({ item, onPress }) {
  const imageUrl = item.image || item.image_url;
  const rating = item.rating || '4.8';
  const price = item.price || 220;

  return (
    <TouchableOpacity style={styles.card} onPress={() => onPress && onPress(item)} activeOpacity={0.9}>
      <View style={styles.imageContainer}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.image} />
        ) : (
          <View style={[styles.image, styles.placeholder]}>
            <Ionicons name="restaurant-outline" size={32} color="#007A8C" />
          </View>
        )}
        {/* Subtle rating pill floating on food image */}
        <View style={styles.ratingBadge}>
          <Ionicons name="star" size={11} color="#F59E0B" />
          <Text style={styles.ratingText}> {rating}</Text>
        </View>
      </View>

      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>{item.name}</Text>
          <View style={[styles.vegBadge, { borderColor: item.isVegetarian ? '#22C55E' : '#EF4444' }]}>
            <View style={[styles.vegDot, { backgroundColor: item.isVegetarian ? '#22C55E' : '#EF4444' }]} />
          </View>
        </View>
        <Text style={styles.category} numberOfLines={1}>
          {item.category || 'Traditional Bengali Cuisine'}
        </Text>
        <View style={styles.footerRow}>
          <Text style={styles.price}>₹{price}</Text>
          <Text style={styles.orderHint}>View Details ›</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 230,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    marginRight: 16,
    shadowColor: '#0C2340',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    overflow: 'hidden',
  },
  imageContainer: {
    width: '100%',
    height: 135,
    position: 'relative',
    backgroundColor: '#F1F5F9',
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  placeholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  ratingBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0C2340',
  },
  content: {
    padding: 12,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0C2340',
    flex: 1,
    letterSpacing: -0.2,
  },
  vegBadge: {
    width: 14,
    height: 14,
    borderWidth: 1.2,
    borderRadius: 3,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6,
  },
  vegDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  category: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
    marginBottom: 8,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  price: {
    fontSize: 16,
    fontWeight: '800',
    color: '#007A8C',
  },
  orderHint: {
    fontSize: 11,
    fontWeight: '600',
    color: '#007A8C',
  },
});
