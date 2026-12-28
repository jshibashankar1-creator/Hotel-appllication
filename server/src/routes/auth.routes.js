import { Router } from 'express';
import { notifyAdminNewOwner } from '../services/notification.service.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '../db/database.js';
import {
  isMongoReady,
  persistModelUpsert,
  User,
  Hotel,
  OwnerProfile,
  Booking,
  Payment,
  Review,
  SupportTicket,
  FoodOrder,
  AuditLog,
} from '../db/mongoPersistence.js';
import { authenticate, JWT_SECRET, requireRole, requireSuperAdmin, revokeToken } from '../middleware/auth.js';
import { ADMIN_ROLES, DEFAULT_ROLE_PERMISSIONS } from '../models/User.js';
import { DeviceToken } from '../models/DeviceToken.js';
import { Notification } from '../models/Notification.js';

const router = Router();

// ============================================================================
// ADMIN SPECIFIC AUTHENTICATION
// ============================================================================

// 1. POST /api/auth/admin/setup — Initial Super Admin Setup (One-time only)
router.post('/admin/setup', async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required for Super Admin setup.' });
    }

    // Security Check: Verify if a super_admin already exists
    const hasSuperAdmin = db.getUsers().some(u => u.role === 'super_admin');
    if (hasSuperAdmin) {
      return res.status(400).json({
        success: false,
        message: 'Initial setup is disabled. A Super Administrator already exists.'
      });
    }

    const existingUser = db.getUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = `USR-SUPER-${Date.now().toString(36).toUpperCase()}`;

    const newAdmin = db.transaction((data) => {
      const superAdmin = {
        id: userId,
        name,
        email: email.toLowerCase(),
        password: passwordHash,
        phone: phone || '',
        role: 'super_admin',
        status: 'active',
        permissions: DEFAULT_ROLE_PERMISSIONS.super_admin,
        createdBy: 'system_setup',
        lastLoginAt: new Date().toISOString(),
        created_at: new Date().toISOString()
      };
      data.users.push(superAdmin);
      return superAdmin;
    });

    await persistModelUpsert(User, { id: newAdmin.id }, newAdmin);

    db.addAuditLog({
      admin_id: newAdmin.id,
      admin_name: newAdmin.name,
      admin_role: newAdmin.role,
      action: 'ADMIN_SETUP',
      resource: 'User',
      resource_id: newAdmin.id,
      details: 'Super Admin initial setup completed successfully.',
      ip_address: req.ip || '127.0.0.1'
    });

    const token = jwt.sign({ userId: newAdmin.id, role: newAdmin.role }, JWT_SECRET, { expiresIn: '7d' });

    return res.status(201).json({
      success: true,
      message: 'Super Administrator setup successful.',
      token,
      user: {
        id: newAdmin.id,
        name: newAdmin.name,
        email: newAdmin.email,
        role: newAdmin.role,
        status: newAdmin.status,
        permissions: newAdmin.permissions,
        phone: newAdmin.phone
      },
      redirectUrl: '/#admin/dashboard'
    });
  } catch (err) {
    console.error('Super Admin setup error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during Super Admin setup.' });
  }
});

// 2. POST /api/auth/admin/login — Dedicated Admin Login (super_admin, admin, support_admin, finance_admin)
router.post('/admin/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const user = db.getUserByEmail(email);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    // Role check: Only platform admins allowed. Explicitly reject hotel_admin, owner, customer
    const ALLOWED_ADMIN_ROLES = ['super_admin', 'admin', 'support_admin', 'finance_admin'];
    if (!ALLOWED_ADMIN_ROLES.includes(user.role)) {
      if (user.role === 'hotel_admin' || user.role === 'owner') {
        return res.status(403).json({
          success: false,
          message: 'This account does not have Admin access. Hotel administrators must log in via the Hotel Admin portal.'
        });
      }
      return res.status(403).json({
        success: false,
        message: 'This account does not have Admin access.'
      });
    }

    // Password validation
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    // Status check: Block inactive, suspended, or pending accounts
    if (user.status && user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: `Account is ${user.status}. Please contact the Super Administrator.`,
        accountStatus: user.status
      });
    }

    // Record last login
    const loginTime = new Date().toISOString();
    db.transaction(data => {
      const target = data.users.find(u => u.id === user.id);
      if (target) target.lastLoginAt = loginTime;
    });
    if (isMongoReady()) {
      await User.updateOne({ id: user.id }, { $set: { lastLoginAt: loginTime } });
    }

    const token = jwt.sign({ userId: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    // Determine targeted landing view by admin role
    let redirectUrl = '#/admin/dashboard';
    if (user.role === 'support_admin') redirectUrl = '#/admin/support';
    else if (user.role === 'finance_admin') redirectUrl = '#/admin/payments';

    return res.json({
      success: true,
      message: 'Admin authentication successful.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status || 'active',
        permissions: user.permissions || DEFAULT_ROLE_PERMISSIONS[user.role] || [],
        phone: user.phone || '',
        lastLoginAt: user.lastLoginAt
      },
      redirectUrl
    });
  } catch (err) {
    console.error('Admin login error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during admin login.' });
  }
});

// 2b. POST /api/auth/hotel-admin/login (and /owner/login) — Dedicated Hotel Admin Login
const handleHotelAdminLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const user = db.getUserByEmail(email);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    // Role check: Only hotel_admin and owner allowed. Explicitly reject super_admin, admin, support_admin, finance_admin, customer
    const ALLOWED_HOTEL_ROLES = ['hotel_admin', 'owner'];
    if (!ALLOWED_HOTEL_ROLES.includes(user.role)) {
      if (['super_admin', 'admin', 'support_admin', 'finance_admin'].includes(user.role)) {
        return res.status(403).json({
          success: false,
          message: 'This account does not have Hotel Admin access. Platform Administrators must log in via the Admin portal.'
        });
      }
      return res.status(403).json({
        success: false,
        message: 'This account does not have Hotel Admin access.'
      });
    }

    // Password validation
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    // Status check
    if (user.status && user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: `Account is ${user.status}. Please contact the Super Administrator.`,
        accountStatus: user.status
      });
    }

    // Find assigned hotel for this hotel_admin / owner
    const hotel = db.getHotels().find(h => h.owner_id === user.id || h.hotel_admin_id === user.id || h.id === user.hotel_id);

    // Record last login
    const hotelLoginTime = new Date().toISOString();
    db.transaction(data => {
      const target = data.users.find(u => u.id === user.id);
      if (target) target.lastLoginAt = hotelLoginTime;
    });
    if (isMongoReady()) {
      await User.updateOne({ id: user.id }, { $set: { lastLoginAt: hotelLoginTime } });
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role, hotelId: hotel ? hotel.id : null },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      success: true,
      message: 'Hotel Admin authentication successful.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status || 'active',
        phone: user.phone || '',
        hotel_id: hotel ? hotel.id : user.hotel_id || null,
        lastLoginAt: user.lastLoginAt
      },
      hotel: hotel || null,
      redirectUrl: '#/hotel-admin/dashboard'
    });
  } catch (err) {
    console.error('Hotel admin login error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during hotel admin login.' });
  }
};

router.post('/hotel-admin/login', handleHotelAdminLogin);
router.post('/owner/login', handleHotelAdminLogin);

// 3. POST /api/auth/admin/create — Controlled Admin Creation (Super Admin only)
router.post('/admin/create', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { name, email, password, phone, role, permissions, status } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ success: false, message: 'Name, email, password, and role are required.' });
    }

    if (!ADMIN_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: `Invalid role. Allowed admin roles: [${ADMIN_ROLES.join(', ')}]`
      });
    }

    const existingUser = db.getUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = `USR-ADM-${Date.now().toString(36).toUpperCase()}`;
    const assignedPermissions = Array.isArray(permissions) && permissions.length > 0
      ? permissions
      : (DEFAULT_ROLE_PERMISSIONS[role] || []);

    const newAdmin = db.transaction((data) => {
      const adminUser = {
        id: userId,
        name,
        email: email.toLowerCase(),
        password: passwordHash,
        phone: phone || '',
        role,
        status: status || 'active',
        permissions: assignedPermissions,
        createdBy: req.user.id,
        lastLoginAt: null,
        created_at: new Date().toISOString()
      };
      data.users.push(adminUser);
      return adminUser;
    });

    db.addAuditLog({
      admin_id: req.user.id,
      admin_name: req.user.name,
      admin_role: req.user.role,
      action: 'ADMIN_CREATED',
      resource: 'User',
      resource_id: newAdmin.id,
      details: `Created new admin '${newAdmin.name}' (${newAdmin.email}) with role '${newAdmin.role}'.`,
      ip_address: req.ip || '127.0.0.1'
    });

    return res.status(201).json({
      success: true,
      message: `Administrator '${newAdmin.name}' created successfully.`,
      user: {
        id: newAdmin.id,
        name: newAdmin.name,
        email: newAdmin.email,
        role: newAdmin.role,
        status: newAdmin.status,
        permissions: newAdmin.permissions,
        phone: newAdmin.phone,
        createdBy: newAdmin.createdBy,
        created_at: newAdmin.created_at
      }
    });
  } catch (err) {
    console.error('Admin create error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during admin creation.' });
  }
});



// ============================================================================
// UNIFIED AUTHENTICATION CONTROLLER (Single Login API for all roles)
// ============================================================================
const handleUnifiedLogin = async (req, res, loginScope = null) => {
  try {
    const { email, password, requiredRole } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = db.getUsers().find(u => u.email && u.email.toLowerCase() === cleanEmail);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    if (user.status && user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Your account is not active',
        status: user.status
      });
    }

    const requestedScope = loginScope || requiredRole;
    if (requestedScope === 'admin') {
      const allowedAdminRoles = ['super_admin', 'admin', 'support_admin', 'finance_admin'];
      if (!allowedAdminRoles.includes(user.role)) {
        return res.status(403).json({ success: false, message: 'This account does not have Admin access.' });
      }
    }

    if (requestedScope === 'hotel_admin' || requestedScope === 'owner') {
      const allowedHotelRoles = ['hotel_admin', 'owner'];
      if (!allowedHotelRoles.includes(user.role)) {
        return res.status(403).json({ success: false, message: 'This account does not have Hotel Admin access.' });
      }
    }

    if (requiredRole && user.role !== requiredRole) {
      const isAdminRole = ['super_admin', 'admin', 'support_admin', 'finance_admin'].includes(user.role);
      const isHotelRole = ['hotel_admin', 'owner'].includes(user.role);

      if (requiredRole === 'admin' && !isAdminRole) {
        return res.status(403).json({ success: false, message: 'Admin access required.' });
      }
      if (requiredRole === 'hotel_admin' && !isHotelRole) {
        return res.status(403).json({ success: false, message: 'Hotel Admin access required.' });
      }
    }

    // Find assigned hotel for Hotel Admin / Owner
    const hotel = db.getHotels().find(h => h.owner_id === user.id || h.hotel_admin_id === user.id || h.id === user.hotel_id);

    // Update last login timestamp
    const unifiedLoginTime = new Date().toISOString();
    db.transaction(data => {
      const target = data.users.find(u => u.id === user.id);
      if (target) target.lastLoginAt = unifiedLoginTime;
    });
    if (isMongoReady()) {
      await User.updateOne({ id: user.id }, { $set: { lastLoginAt: unifiedLoginTime } });
    }

    const token = jwt.sign(
      {
        userId: user.id,
        email: user.email,
        role: user.role,
        hotelId: hotel ? hotel.id : (user.hotel_id || null)
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    let ownerProfile = null;
    if (user.role === 'owner' || user.role === 'hotel_admin') {
      ownerProfile = db.getOwnerProfile(user.id);
    }

    return res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status || 'active',
        phone: user.phone || '',
        avatar: user.avatar || '',
        hotel_id: hotel ? hotel.id : (user.hotel_id || null),
        permissions: user.permissions || DEFAULT_ROLE_PERMISSIONS[user.role] || [],
        lastLoginAt: user.lastLoginAt,
        ownerProfile
      },
      hotel: hotel || null
    });
  } catch (err) {
    console.error('Unified login error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during login.' });
  }
};

// Mount Unified Login on standard & legacy endpoints
router.post('/login', (req, res) => handleUnifiedLogin(req, res, 'unified'));
router.post('/admin/login', (req, res) => handleUnifiedLogin(req, res, 'admin'));
router.post('/hotel-admin/login', (req, res) => handleUnifiedLogin(req, res, 'hotel_admin'));
router.post('/owner/login', (req, res) => handleUnifiedLogin(req, res, 'owner'));

router.post('/logout', authenticate, (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (token) revokeToken(token);

  return res.json({
    success: true,
    message: 'Logged out successfully.'
  });
});

// POST /api/auth/register (Customer & Hotel Partner Self-Registration)
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, phone, role, hotel_name, hotel_address } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required.' });
    }

    // Guard: Prevent public creation of platform admin accounts
    if (['super_admin', 'admin', 'support_admin', 'finance_admin'].includes(role)) {
      return res.status(403).json({
        success: false,
        message: 'Public administration registration is not permitted. Admin accounts must be created by a Super Administrator.'
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existingUser = db.getUsers().find(u => u.email && u.email.toLowerCase() === cleanEmail);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const assignedRole = role === 'hotel_admin' || role === 'owner' ? 'hotel_admin' : 'customer';
    const assignedStatus = assignedRole === 'hotel_admin' ? 'pending' : 'active';
    const userId = `USR-${Date.now().toString(36).toUpperCase()}`;

    let createdHotelObj = null;
    let createdOwnerProfileObj = null;
    const newUser = db.transaction((data) => {
      let hotelId = null;
      if (assignedRole === 'hotel_admin' && hotel_name) {
        hotelId = `HTL-${(data.hotels.length + 1).toString().padStart(3, '0')}`;
        createdHotelObj = {
          id: hotelId,
          name: hotel_name,
          address: hotel_address || 'Pending Location',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
          owner_id: userId,
          owner_name: name,
          hotel_admin_id: userId,
          status: 'under_review',
          created_at: new Date().toISOString()
        };
        data.hotels.push(createdHotelObj);
      }

      const user = {
        id: userId,
        name,
        email: cleanEmail,
        password: passwordHash,
        phone: phone || '',
        role: assignedRole,
        hotel_id: hotelId,
        status: assignedStatus,
        permissions: DEFAULT_ROLE_PERMISSIONS[assignedRole] || [],
        createdBy: 'self_registration',
        lastLoginAt: assignedStatus === 'active' ? new Date().toISOString() : null,
        created_at: new Date().toISOString()
      };
      data.users.push(user);

      if (assignedRole === 'hotel_admin') {
        createdOwnerProfileObj = {
          user_id: userId,
          hotel_id: hotelId,
          business_name: hotel_name || name,
          pan_no: 'PENDING',
          gstin: 'PENDING',
          bank_account: 'PENDING',
          kyc_status: 'pending',
          rejection_reason: null,
          submitted_at: new Date().toISOString(),
          verified_at: null
        };
        data.owner_profiles.push(createdOwnerProfileObj);
      }

      return user;
    });

    await persistModelUpsert(User, { id: newUser.id }, newUser);
    if (createdHotelObj) {
      await persistModelUpsert(Hotel, { id: createdHotelObj.id }, createdHotelObj);
    }
    if (createdOwnerProfileObj) {
      await persistModelUpsert(OwnerProfile, { user_id: createdOwnerProfileObj.user_id }, createdOwnerProfileObj);
    }

    const token = jwt.sign(
      { userId: newUser.id, email: newUser.email, role: newUser.role, hotelId: newUser.hotel_id },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    if (['owner', 'hotel_admin'].includes(assignedRole)) {
      notifyAdminNewOwner(newUser);
    }

    return res.status(201).json({
      success: true,
      message: assignedRole === 'hotel_admin'
        ? 'Registration submitted! Your hotel partner account is pending verification.'
        : 'Account registered successfully.',
      token: assignedStatus === 'active' ? token : null,
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        status: newUser.status,
        phone: newUser.phone
      }
    });
  } catch (err) {
    console.error('Registration error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during registration.' });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  const user = db.getUserById(req.user.id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }

  let ownerProfile = null;
  let resolvedHotelId = user.hotel_id || null;
  if (user.role === 'owner' || user.role === 'hotel_admin') {
    ownerProfile = db.getOwnerProfile(user.id) || null;
    if (!ownerProfile && resolvedHotelId) {
      const assignedHotel = db.getHotelById(resolvedHotelId);
      if (assignedHotel?.owner_id) {
        ownerProfile = db.getOwnerProfile(assignedHotel.owner_id) || null;
      }
    }
    if (!resolvedHotelId) {
      const ownedHotels = db.getHotelsByOwner(user.id);
      if (ownedHotels.length > 0) {
        resolvedHotelId = ownedHotels[0].id;
      }
    }
  }

  return res.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status || 'active',
      hotel_id: resolvedHotelId,
      permissions: user.permissions || DEFAULT_ROLE_PERMISSIONS[user.role] || [],
      phone: user.phone,
      avatar: user.avatar || '',
      lastLoginAt: user.lastLoginAt,
      ownerProfile
    }
  });
});

// ============================================================================
// PROFILE & SETTINGS
// ============================================================================

// GET /api/auth/profile
router.get('/profile', authenticate, (req, res) => {
  const user = db.getUserById(req.user.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

  return res.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      avatar: user.avatar || '',
      address: user.address || ''
    }
  });
});

// PUT /api/auth/profile
router.put('/profile', authenticate, async (req, res) => {
  try {
    const { name, email, phone, avatar, address } = req.body;
    const user = db.getUserById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

    // Validate email format and duplicates if changed
    if (email && email.toLowerCase() !== user.email.toLowerCase()) {
      const existing = db.getUserByEmail(email);
      if (existing) {
        return res.status(400).json({ success: false, message: 'Email is already in use.' });
      }
    }

    const updatedUser = db.transaction((data) => {
      const idx = data.users.findIndex(u => u.id === req.user.id);
      if (idx !== -1) {
        if (name) data.users[idx].name = name;
        if (email) data.users[idx].email = email.toLowerCase();
        if (phone !== undefined) data.users[idx].phone = phone;
        if (avatar !== undefined) data.users[idx].avatar = avatar;
        if (address !== undefined) data.users[idx].address = address;
      }
      return data.users[idx];
    });

    if (updatedUser) {
      await persistModelUpsert(User, { id: updatedUser.id }, updatedUser);
    }

    const safeUser = updatedUser
      ? {
          id: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          phone: updatedUser.phone || '',
          avatar: updatedUser.avatar || '',
          address: updatedUser.address || '',
          role: updatedUser.role,
        }
      : null;

    return res.json({ success: true, message: 'Profile updated successfully.', user: safeUser });
  } catch (err) {
    console.error('Profile update persistence error:', err);
    return res.status(500).json({ success: false, message: 'Failed to persist profile changes.' });
  }
});

// GET /api/auth/settings
router.get('/settings', authenticate, (req, res) => {
  if (!db.data.user_settings) db.data.user_settings = {};
  const settings = db.data.user_settings[req.user.id] || {
    notifications_enabled: true,
    promotional_emails: false,
    language: 'en',
    currency: 'INR'
  };
  return res.json({ success: true, settings });
});

// PUT /api/auth/settings
router.put('/settings', authenticate, (req, res) => {
  const newSettings = req.body;
  
  const updatedSettings = db.transaction((data) => {
    if (!data.user_settings) data.user_settings = {};
    const existing = data.user_settings[req.user.id] || {
      notifications_enabled: true,
      promotional_emails: false,
      language: 'en',
      currency: 'INR'
    };
    
    data.user_settings[req.user.id] = { ...existing, ...newSettings };
    return data.user_settings[req.user.id];
  });

  return res.json({ success: true, message: 'Settings updated.', settings: updatedSettings });
});

const deletionRequestRateMap = new Map();

function checkDeletionRequestRateLimit(ip) {
  const key = String(ip || 'unknown');
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const recent = (deletionRequestRateMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 5) {
    return false;
  }
  recent.push(now);
  deletionRequestRateMap.set(key, recent);
  return true;
}

// POST /api/auth/delete-account-request — Public Web Deletion Request (Google Play Policy)
router.post('/delete-account-request', async (req, res) => {
  try {
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    if (!checkDeletionRequestRateLimit(clientIp)) {
      return res.status(429).json({
        success: false,
        message: 'Too many deletion requests. Please wait a few minutes before trying again.',
      });
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const reason = String(req.body?.reason || '').trim().slice(0, 300);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    const reqId = `DEL-REQ-${Date.now()}`;
    if (isMongoReady()) {
      await AuditLog.create({
        id: reqId,
        action: 'WEB_ACCOUNT_DELETION_REQUEST',
        actor: 'public_web_form',
        details: `Public deletion request submitted for ${email.replace(/(^.).*(@.*$)/, '$1***$2')}${reason ? ` (reason provided)` : ''}.`,
        created_at: new Date().toISOString(),
      }).catch(() => {});
    }

    // Uniform response: never expose whether an arbitrary email has an account
    return res.status(200).json({
      success: true,
      requestId: reqId,
      message:
        'If an account is associated with this email address, your deletion request has been logged and will be processed within 7 business days.',
    });
  } catch (err) {
    console.error('Public deletion request error:', err);
    return res.status(500).json({
      success: false,
      message: 'Unable to submit deletion request right now. Please email support@hotelhub.com.',
    });
  }
});

async function executeAccountDeletion({ userId, actor = 'self_service_app', tokenToRevoke = null }) {
  if (isMongoReady()) {
    await User.deleteOne({ id: userId });
    await DeviceToken.deleteMany({ user_id: userId });
    await Notification.deleteMany({ user_id: userId });
    await SupportTicket.deleteMany({ user_id: userId });

    // Retain financial/tax/booking records as required by applicable tax and accounting obligations,
    // while anonymizing personal identifiers.
    await Booking.updateMany(
      { customer_id: userId },
      {
        $set: {
          customer_name: 'Deleted User',
          customer_email: 'deleted@anonymized.local',
          customer_phone: '',
        },
      }
    );
    await FoodOrder.updateMany(
      { customerId: userId },
      {
        $set: {
          customerName: 'Deleted User',
          customerPhone: '',
        },
      }
    );
    await Payment.updateMany(
      { customer_id: userId },
      { $set: { customer_name: 'Deleted User' } }
    );
    await Review.updateMany(
      { customer_id: userId },
      { $set: { customer_name: 'Deleted User' } }
    );

    await AuditLog.create({
      id: `DEL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      action: 'ACCOUNT_DELETED',
      actor,
      details: `User account ${userId} deleted and associated financial records anonymized.`,
      created_at: new Date().toISOString(),
    }).catch(() => {});
  }

  db.transaction((data) => {
    if (Array.isArray(data.users)) {
      data.users = data.users.filter((u) => u.id !== userId);
    }
    if (data.user_settings && data.user_settings[userId]) {
      delete data.user_settings[userId];
    }
    if (Array.isArray(data.support_tickets)) {
      data.support_tickets = data.support_tickets.filter((t) => t.user_id !== userId);
    }
    if (Array.isArray(data.bookings)) {
      data.bookings.forEach((b) => {
        if (b.customer_id === userId) {
          b.customer_name = 'Deleted User';
          b.customer_email = 'deleted@anonymized.local';
          b.customer_phone = '';
        }
      });
    }
    if (Array.isArray(data.payments)) {
      data.payments.forEach((p) => {
        if (p.customer_id === userId) {
          p.customer_name = 'Deleted User';
        }
      });
    }
    if (Array.isArray(data.reviews)) {
      data.reviews.forEach((r) => {
        if (r.customer_id === userId) {
          r.customer_name = 'Deleted User';
        }
      });
    }
  });

  if (tokenToRevoke) {
    revokeToken(tokenToRevoke);
  }
}

// POST /api/auth/delete-account-web — Verified Self-Service Web Account Deletion (No App Required)
router.post('/delete-account-web', async (req, res) => {
  try {
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    if (!checkDeletionRequestRateLimit(clientIp)) {
      return res.status(429).json({
        success: false,
        message: 'Too many deletion attempts. Please wait before trying again.',
      });
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const isConfirmed =
      req.body?.confirm === true ||
      String(req.body?.confirmation || '').trim().toUpperCase() === 'DELETE';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
      return res.status(400).json({
        success: false,
        message: 'Valid email and password are required.',
      });
    }

    if (!isConfirmed) {
      return res.status(400).json({
        success: false,
        message: 'Please type DELETE to confirm permanent account deletion.',
      });
    }

    let user = db.getUserByEmail(email);
    if (!user && isMongoReady()) {
      user = await User.findOne({ email }).lean();
    }

    // Uniform error message: never reveal whether an email has an account
    if (!user || !user.password) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    if (user.role === 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Super Administrator accounts cannot be self-deleted.',
      });
    }

    await executeAccountDeletion({
      userId: user.id,
      actor: 'self_service_web',
    });

    return res.status(200).json({
      success: true,
      message: 'Your Bengal Stay account and personal profile data have been permanently deleted.',
      retainedRecordsNotice:
        'Booking invoices and payment transaction references are anonymized and retained only as required by applicable tax, accounting, and financial regulations.',
    });
  } catch (err) {
    console.error('Web account deletion error:', err?.message || err);
    return res.status(500).json({
      success: false,
      message: 'Unable to delete account right now. Please email support@hotelhub.com.',
    });
  }
});

// DELETE /api/auth/account — Self-service Account Deletion (Google Play Policy)
router.delete('/account', authenticate, async (req, res) => {
  try {
    if (req.user.role === 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Super Administrator accounts cannot be self-deleted.',
      });
    }

    const requestedTargetId = req.body?.userId || req.body?.accountId;
    if (requestedTargetId && String(requestedTargetId) !== String(req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to delete another user account.',
      });
    }

    const isConfirmed =
      req.body?.confirm === true ||
      String(req.body?.confirmation || '').trim().toUpperCase() === 'DELETE';
    if (!isConfirmed) {
      return res.status(400).json({
        success: false,
        message: 'Explicit confirmation is required to permanently delete your account.',
      });
    }

    const authHeader = req.headers.authorization;
    const tokenToRevoke = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

    await executeAccountDeletion({
      userId: req.user.id,
      actor: 'self_service_app',
      tokenToRevoke,
    });

    return res.json({
      success: true,
      message: 'Your account and associated personal profile data have been permanently deleted.',
      retainedRecordsNotice:
        'Booking invoices and payment transaction references are anonymized and retained only as required by applicable tax, accounting, and financial regulations.',
    });
  } catch (err) {
    console.error('Account deletion error:', err?.message || err);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete account. Please try again or contact support.',
    });
  }
});

export default router;
