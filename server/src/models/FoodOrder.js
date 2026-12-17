import mongoose from 'mongoose';

const foodOrderItemSchema = new mongoose.Schema(
  {
    foodId: { type: String, required: true },
    name: { type: String, required: true },
    originalPrice: { type: Number, default: 0 },
    discountPercentage: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    appliedOfferId: { type: String, default: null },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    subtotal: { type: Number, required: true },
    isVegetarian: { type: Boolean, default: true },
    image: { type: String, default: '' },
  },
  { _id: false }
);

const foodOrderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    customerId: {
      type: String,
      required: true,
      index: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    customerPhone: {
      type: String,
      required: true,
      trim: true,
    },
    hotelId: {
      type: String,
      required: true,
      index: true,
    },
    hotelName: {
      type: String,
      required: true,
    },
    items: {
      type: [foodOrderItemSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must contain at least one food item.',
      },
    },
    originalSubtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    discountTotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    taxes: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    orderStatus: {
      type: String,
      enum: ['Pending', 'Accepted', 'Preparing', 'Ready', 'Completed', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    orderType: {
      type: String,
      enum: ['room_delivery', 'pickup'],
      default: 'room_delivery',
    },
    paymentMethod: {
      type: String,
      enum: ['RAZORPAY', 'ROOM_BILL'],
      default: 'RAZORPAY',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid', 'Failed', 'AddedToRoomBill', 'Refunded'],
      default: 'Pending',
      index: true,
    },
    razorpayOrderId: {
      type: String,
      default: null,
      index: true,
    },
    razorpayPaymentId: {
      type: String,
      default: null,
    },
    razorpaySignature: {
      type: String,
      default: null,
    },
    bookingId: {
      type: String,
      default: null,
      index: true,
    },
    bookingCode: {
      type: String,
      default: null,
    },
    roomId: {
      type: String,
      default: null,
    },
    roomNumber: {
      type: String,
      default: '',
    },
    deliveryDetails: {
      roomNumber: { type: String, default: '' },
      notes: { type: String, default: '' },
    },
    idempotencyKey: {
      type: String,
      default: null,
      index: true,
    },
  },
  { timestamps: true }
);

const FoodOrder = mongoose.models.FoodOrder || mongoose.model('FoodOrder', foodOrderSchema);
export default FoodOrder;
