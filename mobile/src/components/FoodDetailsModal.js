import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Image, ScrollView, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const { width } = Dimensions.get('window');

export default function FoodDetailsModal({
  visible,
  onClose,
  food,
  onAddToCart,
  onUpdateQuantity,
  cartQuantity = 0,
}) {
  const imageUrl = food?.image || food?.image_url;
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl, food]);

  if (!food) return null;

  const hotelName = food.hotel?.name || food.hotelName;
  const rating = food.rating != null ? Number(food.rating).toFixed(1) : null;
  const reviewsCount = food.reviewsCount ?? food.reviews_count ?? food.reviewCount ?? null;
  const hasVegFlag = typeof food.isVegetarian === 'boolean';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.container}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>

          {imageUrl && !imgError ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.image}
              onError={() => setImgError(true)}
            />
          ) : (
            <View style={[styles.image, styles.placeholder]}>
              <Ionicons name="restaurant-outline" size={64} color="#007A8C" />
            </View>
          )}

          <View style={styles.content}>
            <View style={styles.headerRow}>
              <Text style={styles.title}>{food.name}</Text>
              {hasVegFlag ? (
                <View style={[styles.vegBadge, { borderColor: food.isVegetarian ? '#22c55e' : '#ef4444' }]}>
                  <View style={[styles.vegDot, { backgroundColor: food.isVegetarian ? '#22c55e' : '#ef4444' }]} />
                </View>
              ) : null}
            </View>

            {hotelName ? (
              <View style={styles.hotelRow}>
                <Ionicons name="business-outline" size={15} color="#007A8C" style={{ marginRight: 6 }} />
                <Text style={styles.hotelName}>{hotelName}</Text>
              </View>
            ) : null}

            <View style={styles.metaRow}>
              <Text style={styles.category}>
                {food.cuisine ? `${food.category} · ${food.cuisine}` : food.category}
              </Text>
              {rating ? (
                <View style={styles.ratingPill}>
                  <Ionicons name="star" size={13} color="#F59E0B" />
                  <Text style={styles.ratingText}>
                    {' '}{rating}{reviewsCount ? ` (${reviewsCount})` : ''}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.price}>₹{food.price}</Text>

            {food.description ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Description</Text>
                <Text style={styles.descriptionText}>{food.description}</Text>
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Availability</Text>
              <Text style={[styles.statusText, { color: food.isAvailable !== false ? '#22c55e' : '#ef4444' }]}>
                {food.isAvailable !== false ? 'Currently Available' : 'Currently Unavailable'}
              </Text>
            </View>
          </View>
        </ScrollView>

        {onAddToCart && food.isAvailable !== false ? (
          <View style={styles.footer}>
            {cartQuantity > 0 ? (
              <View style={styles.footerStepperRow}>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => onUpdateQuantity && onUpdateQuantity(food, -1)}
                  >
                    <Ionicons name="remove" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                  <Text style={styles.stepperQty}>{cartQuantity}</Text>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => onAddToCart(food)}
                  >
                    <Ionicons name="add" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
                <TouchableOpacity style={styles.doneButton} onPress={onClose} activeOpacity={0.9}>
                  <Text style={styles.doneButtonText}>In Cart · ₹{(food.price || 0) * cartQuantity}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.addToCartButton}
                onPress={() => onAddToCart(food)}
                activeOpacity={0.9}
              >
                <Ionicons name="cart-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.addToCartText}>Add to Cart · ₹{food.price}</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  scrollContent: {
    paddingBottom: 100,
  },
  closeButton: {
    position: 'absolute',
    top: 20,
    right: 20,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  image: {
    width: width,
    height: width * 0.72,
  },
  placeholder: {
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    padding: 20,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0C2340',
    flex: 1,
  },
  vegBadge: {
    width: 20,
    height: 20,
    borderWidth: 1.5,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  vegDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  hotelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  hotelName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#007A8C',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  category: {
    fontSize: 14,
    color: '#64748b',
    fontWeight: '600',
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0C2340',
  },
  price: {
    fontSize: 22,
    fontWeight: '800',
    color: '#007A8C',
    marginBottom: 20,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0C2340',
    marginBottom: 8,
  },
  descriptionText: {
    fontSize: 15,
    lineHeight: 24,
    color: '#475569',
  },
  statusText: {
    fontSize: 15,
    fontWeight: '600',
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#EDF2F7',
  },
  addToCartButton: {
    backgroundColor: '#007A8C',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
  },
  addToCartText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  footerStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepper: {
    backgroundColor: '#007A8C',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 14,
  },
  stepperBtn: {
    padding: 2,
  },
  stepperQty: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    minWidth: 20,
    textAlign: 'center',
  },
  doneButton: {
    flex: 1,
    backgroundColor: '#D9531E',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
  },
  doneButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
