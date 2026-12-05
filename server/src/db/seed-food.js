import 'dotenv/config';
import { db } from './database.js';

const VARIED_MENU_POOL = [
  {
    name: 'Chicken Biryani',
    category: 'Biryani',
    cuisine: 'Mughlai & Bengali',
    description: 'Fragrant basmati rice slow-cooked with spiced chicken, saffron, and caramelized onions, served with raita.',
    price: 320,
    image: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
    isVegetarian: false,
    isAvailable: true,
    rating: 4.8,
    reviewsCount: 134,
  },
  {
    name: 'Paneer Butter Masala',
    category: 'Dinner',
    cuisine: 'North Indian',
    description: 'Soft cottage cheese cubes simmered in rich tomato-cashew butter gravy, served with warm butter naan.',
    price: 275,
    image: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80',
    isVegetarian: true,
    isAvailable: true,
    rating: 4.7,
    reviewsCount: 118,
  },
  {
    name: 'Veg Thali',
    category: 'Lunch',
    cuisine: 'Indian',
    description: 'Wholesome platter with steamed rice, dal tadka, seasonal sabzi, paneer curry, chapati, salad, and sweet.',
    price: 240,
    image: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=800&q=80',
    isVegetarian: true,
    isAvailable: true,
    rating: 4.6,
    reviewsCount: 95,
  },
  {
    name: 'Chicken Curry',
    category: 'Dinner',
    cuisine: 'Indian',
    description: 'Homestyle bone-in chicken simmered in aromatic onion, ginger, garlic, and roasted spice gravy.',
    price: 290,
    image: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80',
    isVegetarian: false,
    isAvailable: true,
    rating: 4.7,
    reviewsCount: 109,
  },
  {
    name: 'Masala Dosa',
    category: 'Breakfast',
    cuisine: 'South Indian',
    description: 'Crisp golden fermented crepe stuffed with spiced potato masala, served with sambar and coconut chutney.',
    price: 150,
    image: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80',
    isVegetarian: true,
    isAvailable: true,
    rating: 4.8,
    reviewsCount: 142,
  },
  {
    name: 'Chilli Paneer Dry',
    category: 'Snacks',
    cuisine: 'Indo-Chinese',
    description: 'Crispy fried paneer tossed with bell peppers, onions, garlic, and tangy soy-chilli sauce.',
    price: 230,
    image: 'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80',
    isVegetarian: true,
    isAvailable: true,
    rating: 4.6,
    reviewsCount: 84,
  },
  {
    name: 'Fresh Lime Soda & Mint Cooler',
    category: 'Beverages',
    cuisine: 'Indian',
    description: 'Chilled sparkling lime cooler with fresh garden mint leaves and a pinch of roasted cumin.',
    price: 90,
    image: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80',
    isVegetarian: true,
    isAvailable: true,
    rating: 4.7,
    reviewsCount: 68,
  },
  {
    name: 'Aloo Paratha & Curd',
    category: 'Breakfast',
    cuisine: 'North Indian',
    description: 'Two flaky whole-wheat parathas stuffed with spiced mashed potatoes, served with fresh curd and pickle.',
    price: 140,
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80',
    isVegetarian: true,
    isAvailable: true,
    rating: 4.6,
    reviewsCount: 77,
  },
  {
    name: 'Coastal Prawn Curry & Rice',
    category: 'Lunch',
    cuisine: 'Bengali',
    description: 'Succulent coastal prawns cooked in creamy coconut-mustard gravy, served with steamed basmati rice.',
    price: 410,
    image: 'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=800&q=80',
    isVegetarian: false,
    isAvailable: true,
    rating: 4.9,
    reviewsCount: 151,
  },
  {
    name: 'Classic Cold Coffee',
    category: 'Beverages',
    cuisine: 'Continental',
    description: 'Rich espresso blended with chilled milk, vanilla ice cream, and a dusting of cocoa.',
    price: 130,
    image: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80',
    isVegetarian: true,
    isAvailable: true,
    rating: 4.7,
    reviewsCount: 88,
  },
];

/**
 * Idempotently ensures every existing hotel in the database has at least `targetCount` food items.
 * Preserves all existing items and never inserts duplicates for the same hotel.
 */
export function ensureFiveFoodItemsPerHotel(targetCount = 5) {
  const hotels = db.getHotels();
  const report = [];

  hotels.forEach((hotel, hotelIdx) => {
    const existingItems = db.getFoodItemsByHotel(hotel.id);
    const existingNames = new Set(
      existingItems.map((item) => (item.name || '').trim().toLowerCase())
    );

    const needed = Math.max(0, targetCount - existingItems.length);
    let addedCount = 0;
    const addedNames = [];

    if (needed > 0) {
      for (let offset = 0; offset < VARIED_MENU_POOL.length && addedCount < needed; offset++) {
        const candidate = VARIED_MENU_POOL[(hotelIdx * 2 + offset) % VARIED_MENU_POOL.length];
        const key = candidate.name.trim().toLowerCase();
        if (existingNames.has(key)) continue;

        db.createFoodItem({
          hotel_id: hotel.id,
          ...candidate,
        });
        existingNames.add(key);
        addedNames.push(candidate.name);
        addedCount += 1;
      }
    }

    report.push({
      hotelId: hotel.id,
      hotelName: hotel.name,
      previousCount: existingItems.length,
      addedCount,
      addedNames,
      finalCount: existingItems.length + addedCount,
    });
  });

  return report;
}

if (process.argv[1] && process.argv[1].endsWith('seed-food.js')) {
  const results = ensureFiveFoodItemsPerHotel(5);
  console.log('Per-hotel food seed report:');
  console.table(
    results.map((r) => ({
      HotelID: r.hotelId,
      Hotel: r.hotelName,
      Previous: r.previousCount,
      Added: r.addedCount,
      Final: r.finalCount,
    }))
  );
  process.exit(0);
}
