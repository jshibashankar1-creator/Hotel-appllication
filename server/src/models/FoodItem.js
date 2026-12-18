import mongoose from 'mongoose';

const foodItemSchema = new mongoose.Schema({
  id: {
    type: String,
    unique: true,
    sparse: true,
    index: true
  },
  hotel: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Hotel',
    required: false
  },
  hotel_id: {
    type: String,
    index: true
  },
  name: {
    type: String,
    required: true
  },
  category: {
    type: String,
    required: true,
    enum: ['All', 'Biryani', 'Indian', 'Chinese', 'Continental', 'Snacks', 'Beverages', 'Breakfast', 'Lunch', 'Dinner', 'Bengali', 'Other']
  },
  cuisine: {
    type: String,
    default: 'Indian'
  },
  description: {
    type: String,
    default: ''
  },
  price: {
    type: Number,
    required: true
  },
  image: {
    type: String,
    default: ''
  },
  isVegetarian: {
    type: Boolean,
    default: true
  },
  isAvailable: {
    type: Boolean,
    default: true
  },
  displayOrder: {
    type: Number,
    default: 0
  },
  rating: {
    type: Number,
    default: 4.5
  },
  reviewsCount: {
    type: Number,
    default: 0
  }
}, { timestamps: true });

const FoodItem = mongoose.model('FoodItem', foodItemSchema);
export default FoodItem;
