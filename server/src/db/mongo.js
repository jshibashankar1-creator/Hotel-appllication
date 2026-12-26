import mongoose from 'mongoose';
import * as models from '../models/index.js';

const MONGODB_URI = process.env.MONGODB_URI || process.env.DATABASE_URI || 'mongodb://localhost:27017/hotelhub';

let isConnected = false;
let listenersBound = false;

function bindConnectionListeners() {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on('connected', () => {
    isConnected = true;
  });
  mongoose.connection.on('disconnected', () => {
    isConnected = false;
  });
  mongoose.connection.on('error', (err) => {
    isConnected = false;
    console.warn('⚠️ MongoDB runtime error:', err.message);
  });
}

export async function connectDB() {
  bindConnectionListeners();
  if (isConnected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  try {
    const conn = await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 5000
    });
    isConnected = true;
    console.log(`🍃 Connected to MongoDB Database successfully (${conn.connection.host}/${conn.connection.name})`);
    return conn;
  } catch (err) {
    isConnected = false;
    console.warn(`⚠️ MongoDB connection warning (${MONGODB_URI}):`, err.message);
    console.log('ℹ️ Server will continue operating with persistent database sync.');
    return null;
  }
}

export function isMongoConnected() {
  return isConnected && mongoose.connection.readyState === 1;
}

export { models };
