import React, { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator, BottomTabBar } from '@react-navigation/bottom-tabs';
import { View, StyleSheet, Platform } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';

import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';
import { CartProvider } from './src/context/CartContext';
import { WishlistProvider, useWishlist } from './src/context/WishlistContext';
import { NotificationProvider, useNotifications } from './src/context/NotificationContext';
import BrandedSplashScreen from './src/components/BrandedSplashScreen';
import { mobileApi } from './src/services/api';
import { COLORS } from './src/theme/colors';

// Screens
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import HomeScreen from './src/screens/HomeScreen';
import SearchScreen from './src/screens/SearchScreen';
import OffersScreen from './src/screens/OffersScreen';
import MyBookingsScreen from './src/screens/MyBookingsScreen';
import WishlistScreen from './src/screens/WishlistScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import SupportScreen from './src/screens/SupportScreen';
import FoodCheckoutScreen from './src/screens/FoodCheckoutScreen';
import FoodOrderSuccessScreen from './src/screens/FoodOrderSuccessScreen';
import MyFoodOrdersScreen from './src/screens/MyFoodOrdersScreen';
import NotificationCenterScreen from './src/screens/NotificationCenterScreen';

import HotelDetailsScreen from './src/screens/HotelDetailsScreen';
import RoomDetailsScreen from './src/screens/RoomDetailsScreen';
import BookingReviewScreen from './src/screens/BookingReviewScreen';
import PaymentScreen from './src/screens/PaymentScreen';
import BookingConfirmationScreen from './src/screens/BookingConfirmationScreen';
import BookingDetailsScreen from './src/screens/BookingDetailsScreen';
import CancellationScreen from './src/screens/CancellationScreen';
import ReviewModalScreen from './src/screens/ReviewModalScreen';

import { TabIcon } from './src/components/TabIcons';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MainTabNavigator() {
  const { theme, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 12);

  return (
    <Tab.Navigator
      tabBar={(props) => {
        const currentRouteName = props.state.routes[props.state.index]?.name;
        if (currentRouteName === 'Profile') {
          return null;
        }
        return <BottomTabBar {...props} />;
      }}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: '#FF6A00',
        tabBarInactiveTintColor: isDark ? '#9CA3AF' : '#6B7280',
        tabBarStyle: route.name === 'Profile'
          ? { display: 'none', height: 0, paddingBottom: 0, paddingTop: 0, borderTopWidth: 0, elevation: 0 }
          : {
              backgroundColor: isDark ? '#171A21' : '#FFFFFF',
              borderTopWidth: 1,
              borderTopColor: isDark ? '#2A303A' : '#FFE8D6',
              height: 56 + bottomInset,
              paddingBottom: bottomInset,
              paddingTop: 8,
              elevation: 8,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: -2 },
              shadowOpacity: 0.05,
              shadowRadius: 6,
            },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.1,
          marginTop: 2,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
        },
        tabBarIcon: ({ focused, color, size }) => (
          <TabIcon
            name={route.name}
            focused={focused}
            color={color}
            size={size}
          />
        ),
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: 'Home' }} />
      <Tab.Screen name="Explore" component={SearchScreen} options={{ title: 'Explore' }} />
      <Tab.Screen name="Bookings" component={MyBookingsScreen} options={{ title: 'Bookings' }} />
      <Tab.Screen name="Deals" component={MyFoodOrdersScreen} options={{ title: 'Orders' }} />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          title: 'Profile',
          tabBarStyle: { display: 'none' },
        }}
      />
    </Tab.Navigator>
  );
}

const linking = {
  prefixes: ['/', 'hotelhub://'],
  config: {
    initialRouteName: 'MainTabs',
    screens: {
      Login: 'login',
      Register: 'signup',
      MainTabs: {
        path: '',
        screens: {
          Home: '',
          Explore: 'explore',
          Bookings: 'bookings',
          Deals: 'deals',
          Profile: 'profile'
        }
      },
      HotelDetails: {
        path: 'hotel/:id',
        parse: {
          id: (id) => `${id}`,
        },
        stringify: {
          hotel: () => undefined,
          bookingDates: () => undefined,
        },
      },
      RoomDetails: 'room/:id',
      BookingReview: 'review',
      Payment: 'payment',
      BookingConfirmation: 'confirmation',
      BookingDetails: 'booking-details/:id',
      Cancellation: 'cancellation',
      ReviewModal: 'write-review',
      Support: 'support',
      Wishlist: 'wishlist',
      NotificationCenter: 'notifications'
    }
  }
};

function AppContent({ navigationRef }) {
  const { theme, isDark, ready: themeReady } = useTheme();
  const { refreshWishlist } = useWishlist();
  const { refreshNotifications, syncPushToken } = useNotifications();
  const [sessionReady, setSessionReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    let active = true;
    mobileApi
      .restoreSession()
      .catch(() => {})
      .finally(() => {
        if (active) {
          setSessionReady(true);
          if (mobileApi.token) {
            refreshWishlist({ silent: true });
            refreshNotifications({ silent: true });
            syncPushToken();
          }
        }
      });
    return () => {
      active = false;
    };
  }, [refreshWishlist, refreshNotifications, syncPushToken]);

  const appReady = sessionReady && themeReady;

  return (
    <View style={{ flex: 1, backgroundColor: '#FFF5EA' }}>
      {appReady ? (
        <NavigationContainer ref={navigationRef} linking={linking}>
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor="transparent" translucent />
      <Stack.Navigator
        initialRouteName="MainTabs"
        screenOptions={{
          headerStyle: {
            backgroundColor: isDark ? (theme?.primaryDark || '#0F1115') : '#FFFFFF',
          },
          headerTintColor: isDark ? (theme?.textPrimary || '#FFFFFF') : '#1A1A2E',
          headerTitleStyle: {
            fontWeight: '700',
            fontSize: 16,
          },
        }}
      >
        <Stack.Screen
          name="Login"
          component={LoginScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Register"
          component={RegisterScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="MainTabs"
          component={MainTabNavigator}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="HotelDetails"
          component={HotelDetailsScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="RoomDetails"
          component={RoomDetailsScreen}
          options={{ title: 'Room Details' }}
        />
        <Stack.Screen
          name="BookingReview"
          component={BookingReviewScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Payment"
          component={PaymentScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="BookingConfirmation"
          component={BookingConfirmationScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="BookingDetails"
          component={BookingDetailsScreen}
          options={{ title: 'Digital Itinerary' }}
        />
        <Stack.Screen
          name="Cancellation"
          component={CancellationScreen}
          options={{ title: 'Cancel Stay' }}
        />
        <Stack.Screen
          name="ReviewModal"
          component={ReviewModalScreen}
          options={{ title: 'Write Verified Review' }}
        />
        <Stack.Screen
          name="Support"
          component={SupportScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Wishlist"
          component={WishlistScreen}
          options={{ title: 'Saved Luxury Stays' }}
        />
        <Stack.Screen
          name="Offers"
          component={OffersScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="FoodCheckout"
          component={FoodCheckoutScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="FoodOrderSuccess"
          component={FoodOrderSuccessScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="MyFoodOrders"
          component={MyFoodOrdersScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="NotificationCenter"
          component={NotificationCenterScreen}
          options={{ headerShown: false }}
        />
      </Stack.Navigator>
    </NavigationContainer>
      ) : null}
      {!splashDone ? (
        <BrandedSplashScreen
          isReady={appReady}
          onFinish={() => setSplashDone(true)}
        />
      ) : null}
    </View>
  );
}

export default function App() {
  const navigationRef = useNavigationContainerRef();
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <CartProvider>
          <WishlistProvider>
            <NotificationProvider navigationRef={navigationRef}>
              <AppContent navigationRef={navigationRef} />
            </NotificationProvider>
          </WishlistProvider>
        </CartProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  tabIconContainer: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconContainerActive: {
    backgroundColor: 'transparent',
  },
});
