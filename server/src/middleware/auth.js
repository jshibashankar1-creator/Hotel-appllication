import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { db } from '../db/database.js';
import { User } from '../models/User.js';

if (!process.env.JWT_SECRET) {
  console.error("FATAL ERROR: JWT_SECRET is not defined in the environment.");
  process.exit(1);
}
export const JWT_SECRET = process.env.JWT_SECRET;
const revokedTokens = new Set();

export function revokeToken(token) {
  if (!token) return;
  revokedTokens.add(token);
}

export function isTokenRevoked(token) {
  return Boolean(token && revokedTokens.has(token));
}

export async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Authentication required. No token provided.' });
  }

  const token = authHeader.split(' ')[1];
  if (isTokenRevoked(token)) {
    return res.status(401).json({
      success: false,
      code: 'TOKEN_REVOKED',
      isRevoked: true,
      message: 'Session has been revoked. Please log in again.'
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    let user = db.getUserById(decoded.userId);

    // Fallback to MongoDB if in-memory store hasn't hydrated this user yet (e.g. cold start or new registration)
    if (!user && mongoose.connection.readyState === 1) {
      const mongoUser = await User.findOne({ id: decoded.userId }).lean();
      if (mongoUser) {
        user = {
          id: mongoUser.id,
          name: mongoUser.name,
          email: mongoUser.email,
          phone: mongoUser.phone || '',
          role: mongoUser.role,
          status: mongoUser.status || 'active',
          permissions: mongoUser.permissions || [],
          hotel_id: mongoUser.hotel_id || null,
          avatar: mongoUser.avatar || '',
        };
        if (Array.isArray(db.data?.users) && !db.data.users.some(u => u.id === user.id)) {
          db.data.users.push({ ...mongoUser });
        }
      }
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_TOKEN',
        message: 'User account no longer exists.'
      });
    }

    // Status check: Block suspended or inactive accounts immediately
    if (user.status && user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: `Account is ${user.status}. Please contact administrator support.`,
        accountStatus: user.status
      });
    }

    const hotel = db.getHotels().find(h => h.owner_id === user.id || h.hotel_admin_id === user.id || h.id === user.hotel_id);
    const assignedHotelId = hotel ? hotel.id : (user.hotel_id || decoded.hotelId || null);

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status || 'active',
      hotel_id: assignedHotelId,
      hotelId: assignedHotelId,
      permissions: user.permissions || [],
      phone: user.phone || ''
    };
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        code: 'TOKEN_EXPIRED',
        isExpired: true,
        message: 'Session expired. Please log in again.'
      });
    }
    return res.status(401).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: 'Invalid or malformed authentication token.'
    });
  }
}

// Alias
export const authenticateUser = authenticate;

/**
 * Role-Based Access Control Guard (Strict)
 */
export function requireRole(...allowedRoles) {
  const flattenedRoles = allowedRoles.flat();
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const userRole = req.user.role;

    // Strict direct match only (No overlapping aliases)
    if (flattenedRoles.includes(userRole)) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: `Access denied. Requires role: [${flattenedRoles.join(', ')}]. Current role: '${userRole}'`
    });
  };
}

/**
 * Permission-Based Access Control Guard
 */
export function requirePermission(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const userPerms = new Set(req.user.permissions || []);
    const hasAllPerms = requiredPermissions.every(p => userPerms.has(p));

    if (hasAllPerms) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: `Access denied. Missing required permission: [${requiredPermissions.join(', ')}]`
    });
  };
}

/**
 * Tenant Access Guard
 * Verifies if the authenticated user has access to the requested property
 */
export function requireTenantAccess(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  // Phase 3 implementation details will go here, 
  // but for Phase 2, this conceptual layer is established.
  return next();
}

// Dedicated Role Middleware Helpers (Strict mappings)
export const requireSuperAdmin = requireRole('super_admin');
export const requireAdmin = requireRole('super_admin', 'admin');
export const requireFinanceAdmin = requireRole('finance_admin');
export const requireSupportAdmin = requireRole('support_admin');
export const requireHotelAdmin = requireRole('hotel_admin');

// Aliases for compatibility
export const protect = authenticate;
export const restrictTo = (...roles) => requireRole(...roles);

