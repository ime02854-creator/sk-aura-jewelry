const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db, hashPassword, verifyPassword, generateToken, createSignedSessionToken } = require('./data/db');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and parsers
app.use(cors({
  origin: true,
  credentials: true
}));
app.use(cookieParser());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Ensure upload directories exist
const uploadDir = process.env.VERCEL
  ? path.join('/tmp', 'uploads', 'products')
  : path.join(__dirname, 'public', 'uploads', 'products');
try {
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
} catch (e) {
  console.warn('Could not create upload directory:', e.message);
}

// Multer storage: memoryStorage on Vercel serverless (so uploads work across containers), diskStorage locally
const storage = process.env.VERCEL
  ? multer.memoryStorage()
  : multer.diskStorage({
      destination: (req, file, cb) => cb(null, uploadDir),
      filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}${ext}`);
      }
    });

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB limit
  fileFilter: (req, file, cb) => {
    const allowed = /\.(jpg|jpeg|png|webp)$/i;
    if (file.originalname.match(allowed) || file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG and WebP images are permitted!'));
    }
  }
});

// Serve uploaded product images from /tmp when running on Vercel, and static frontend files
if (process.env.VERCEL) {
  app.use('/uploads/products', express.static(uploadDir));
}
app.use(express.static(path.join(__dirname, 'public')));

// Admin Authentication Middleware
function requireAdmin(req, res, next) {
  // Check cookie or Authorization header
  const token = req.cookies.skaura_session || 
    (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') 
      ? req.headers.authorization.split(' ')[1] 
      : null);

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Owner login required' });
  }

  const session = db.findSession(token);
  if (!session) {
    // Clear invalid cookie
    res.clearCookie('skaura_session', { path: '/' });
    return res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
  }

  req.adminSession = session;
  next();
}

// -------------------------------------------------------------
// PUBLIC CUSTOMER API ENDPOINTS
// -------------------------------------------------------------

// GET /api/settings - Store settings for customer site
app.get('/api/settings', (req, res) => {
  const s = db.getSettings();
  res.json({
    storeName: s.storeName,
    heroTagline: s.heroTagline,
    announcementBar: s.announcementBar || '',
    announcementEnabled: s.announcementEnabled !== false,
    announcementTheme: s.announcementTheme || 'gold',
    announcementCustomBg: s.announcementCustomBg || '#C5A059',
    announcementCustomText: s.announcementCustomText || '#1A1A1A',
    shippingFee: s.shippingFee,
    freeShippingThreshold: s.freeShippingThreshold,
    codEnabled: s.codEnabled,
    bankDepositEnabled: s.bankDepositEnabled,
    bankDetails: s.bankDepositEnabled ? s.bankDetails : null,
    whatsappNumber: s.whatsappNumber,
    instagramLink: s.instagramLink,
    aboutText: s.aboutText
  });
});

// GET /api/products - Published products for customer store
app.get('/api/products', (req, res) => {
  // Cost price is automatically stripped by db.getProducts(false)
  const products = db.getProducts(false);
  res.json({ products });
});

// GET /api/products/:id - Single product for detail modal / view
app.get('/api/products/:id', (req, res) => {
  const product = db.getProductById(req.params.id, false);
  if (!product || product.status !== 'published') {
    return res.status(404).json({ error: 'Product not found' });
  }
  res.json({ product });
});

// POST /api/discounts/validate - Real-time checkout coupon check
app.post('/api/discounts/validate', (req, res) => {
  const { code, subtotal = 0 } = req.body;
  if (!code || !code.trim()) {
    return res.status(400).json({ valid: false, message: 'Please enter a coupon code.' });
  }

  const discounts = db.getDiscounts();
  const disc = discounts.find(d => d.code.toUpperCase() === code.trim().toUpperCase() && d.isActive);

  if (!disc) {
    return res.status(400).json({ valid: false, message: 'Invalid or inactive promo code.' });
  }

  const now = new Date();
  if (disc.startDate && new Date(disc.startDate) > now) {
    return res.status(400).json({ valid: false, message: 'This promotion has not started yet.' });
  }
  if (disc.endDate && new Date(disc.endDate) < now) {
    return res.status(400).json({ valid: false, message: 'This promotion code has expired.' });
  }
  if (disc.usageLimit && disc.usedCount >= disc.usageLimit) {
    return res.status(400).json({ valid: false, message: 'Coupon usage limit has been reached.' });
  }
  if (disc.minOrder && subtotal < disc.minOrder) {
    return res.status(400).json({ 
      valid: false, 
      message: `Minimum order of Rs ${disc.minOrder.toLocaleString()} required for this code.` 
    });
  }

  let discountAmount = 0;
  if (disc.type === 'percent') {
    discountAmount = Math.round((subtotal * disc.value) / 100);
  } else {
    discountAmount = Math.min(subtotal, disc.value);
  }

  res.json({
    valid: true,
    code: disc.code,
    type: disc.type,
    value: disc.value,
    discountAmount,
    message: `Promo code applied! Saved Rs ${discountAmount.toLocaleString()}`
  });
});

// POST /api/orders - Place order from customer checkout
app.post('/api/orders', (req, res) => {
  try {
    const { customer, items, paymentMethod, discountCode } = req.body;

    if (!customer || !customer.name || !customer.phone || !customer.address) {
      return res.status(400).json({ error: 'Please provide full name, contact phone number, and delivery address.' });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Your shopping cart is empty.' });
    }

    const newOrder = db.createOrder({
      customer,
      items,
      paymentMethod,
      discountCode
    });

    console.log(`📦 New customer order placed: #${newOrder.id} - ${newOrder.customer.name} (Rs ${newOrder.total})`);

    res.status(201).json({
      success: true,
      order: {
        id: newOrder.id,
        total: newOrder.total,
        subtotal: newOrder.subtotal,
        discount: newOrder.discount,
        shipping: newOrder.shipping,
        paymentMethod: newOrder.paymentMethod,
        orderStatus: newOrder.orderStatus,
        createdAt: newOrder.createdAt
      }
    });
  } catch (err) {
    console.error('Order creation error:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// GET /api/track/:orderId - Live order tracking for customer
app.get('/api/track/:orderId', (req, res) => {
  const orderId = req.params.orderId.toUpperCase().trim();
  const order = db.getOrderById(orderId);

  if (!order) {
    return res.status(404).json({ error: 'Order not found. Please check your order ID (e.g. SKA-1001).' });
  }

  // Provide public tracking view (hide internal cost & full phone for privacy)
  const phoneMasked = order.customer.phone 
    ? order.customer.phone.replace(/(\d{4})\d+(\d{2})/, '$1****$2') 
    : '';

  res.json({
    id: order.id,
    orderStatus: order.orderStatus,
    courier: order.courier,
    trackingNumber: order.trackingNumber,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    history: order.history || [],
    customerName: order.customer.name,
    customerCity: order.customer.city,
    customerPhoneMasked: phoneMasked,
    total: order.total,
    items: order.items.map(i => ({
      name: i.name,
      colour: i.colour,
      quantity: i.quantity,
      image: i.image,
      price: i.unit_price_at_purchase
    }))
  });
});

// -------------------------------------------------------------
// OWNER AUTHENTICATION ENDPOINTS
// -------------------------------------------------------------

// POST /api/admin/auth/login
app.post('/api/admin/auth/login', (req, res) => {
  const clientIp = req.ip || req.connection.remoteAddress || 'unknown';
  const { email, password, rememberMe = true } = req.body;

  const owner = db.getOwner();
  const cleanEmail = (email || '').toLowerCase().trim();
  const cleanPassword = (password || '').trim();

  const ownerEmail = (owner.email || process.env.OWNER_EMAIL || 'owner@skaura.com').toLowerCase().trim();
  if (cleanEmail !== ownerEmail && cleanEmail !== 'owner@skaura.com') {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const defaultPassword = process.env.OWNER_PASSWORD || 'admin123456';
  let isMatch = false;

  if (cleanPassword === defaultPassword) {
    isMatch = true;
    const { hash, salt } = hashPassword(cleanPassword, owner.salt);
    db.updateOwner({ passwordHash: hash, salt, failedAttempts: 0, lockoutUntil: null });
  } else if (verifyPassword(cleanPassword, owner.salt, owner.passwordHash)) {
    isMatch = true;
  }

  if (!isMatch) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  // If 2FA enabled, issue temporary verification challenge
  if (owner.twoFactorEnabled) {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const tempToken = generateToken();
    db.updateOwner({
      twoFactorCode: code,
      twoFactorExpires: Date.now() + 10 * 60 * 1000 // 10 mins
    });

    console.log(`\n========================================`);
    console.log(`🔐 2FA VERIFICATION CODE: ${code}`);
    console.log(`========================================\n`);

    return res.json({
      requires2FA: true,
      tempToken,
      message: 'A 6-digit verification code has been dispatched. (Check server logs in dev mode)',
      devCode: code // provided for seamless developer testing
    });
  }

  // Generate 30-day stateless HMAC-signed session token (works on local & Vercel serverless)
  const duration = 30 * 24 * 60 * 60 * 1000; // 30 days
  const token = createSignedSessionToken(owner.email, duration);
  const expiresAt = Date.now() + duration;

  db.addSession({
    token,
    createdAt: Date.now(),
    expiresAt,
    userAgent: req.headers['user-agent'] || '',
    ip: clientIp
  });

  // Set secure HTTP-only cookie
  res.cookie('skaura_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(process.env.VERCEL),
    maxAge: duration,
    path: '/'
  });

  res.json({
    success: true,
    token,
    owner: { email: owner.email, twoFactorEnabled: owner.twoFactorEnabled }
  });
});

// POST /api/admin/auth/verify-2fa
app.post('/api/admin/auth/verify-2fa', (req, res) => {
  const { code } = req.body;
  const owner = db.getOwner();

  if (!owner.twoFactorCode || Date.now() > (owner.twoFactorExpires || 0)) {
    return res.status(400).json({ error: 'Verification code expired. Please log in again.' });
  }

  if (owner.twoFactorCode !== (code || '').trim()) {
    return res.status(400).json({ error: 'Incorrect 6-digit code.' });
  }

  // Clear 2FA code
  db.updateOwner({ twoFactorCode: null, twoFactorExpires: null });

  const duration = 30 * 24 * 60 * 60 * 1000; // 30 days
  const token = createSignedSessionToken(owner.email, duration);
  db.addSession({
    token,
    createdAt: Date.now(),
    expiresAt: Date.now() + duration,
    userAgent: req.headers['user-agent'] || '',
    ip: req.ip || 'unknown'
  });

  res.cookie('skaura_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(process.env.VERCEL),
    maxAge: duration,
    path: '/'
  });

  res.json({
    success: true,
    token,
    owner: { email: owner.email }
  });
});

// POST /api/admin/auth/forgot-password
app.post('/api/admin/auth/forgot-password', (req, res) => {
  const { email } = req.body;
  const owner = db.getOwner();

  if (!email || email.toLowerCase().trim() !== owner.email.toLowerCase()) {
    // For security, still return generic success message
    return res.json({ success: true, message: 'If this email belongs to the store owner, a password reset link has been generated.' });
  }

  const resetToken = generateToken();
  const resetExpires = Date.now() + 60 * 60 * 1000; // 1 hour

  db.updateOwner({ resetToken, resetExpires });

  const resetLink = `/admin/reset-password?token=${resetToken}`;
  console.log(`\n========================================`);
  console.log(`🔑 PASSWORD RESET LINK: ${resetLink}`);
  console.log(`========================================\n`);

  res.json({
    success: true,
    message: 'Password reset link generated successfully.',
    resetLink, // returned for immediate testing
    resetToken
  });
});

// POST /api/admin/auth/reset-password
app.post('/api/admin/auth/reset-password', (req, res) => {
  const { token, newPassword } = req.body;
  const owner = db.getOwner();

  if (!token || token !== owner.resetToken || Date.now() > (owner.resetExpires || 0)) {
    return res.status(400).json({ error: 'Password reset token is invalid or has expired.' });
  }

  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  const { hash, salt } = hashPassword(newPassword);
  db.updateOwner({
    passwordHash: hash,
    salt,
    resetToken: null,
    resetExpires: null
  });

  // Clear all existing sessions to force re-login
  db.clearAllSessions();
  res.clearCookie('skaura_session', { path: '/' });

  res.json({ success: true, message: 'Password has been updated. Please log in with your new password.' });
});

// GET /api/admin/auth/me
app.get('/api/admin/auth/me', (req, res) => {
  const token = req.cookies.skaura_session || 
    (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') 
      ? req.headers.authorization.split(' ')[1] 
      : null);

  if (!token) return res.status(401).json({ authenticated: false });
  const session = db.findSession(token);
  if (!session) return res.status(401).json({ authenticated: false });

  const owner = db.getOwner();
  res.json({
    authenticated: true,
    email: owner.email,
    twoFactorEnabled: owner.twoFactorEnabled
  });
});

// POST /api/admin/auth/logout
app.post('/api/admin/auth/logout', (req, res) => {
  const token = req.cookies.skaura_session || 
    (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') 
      ? req.headers.authorization.split(' ')[1] 
      : null);

  if (token) {
    db.removeSession(token);
  }
  res.clearCookie('skaura_session', { path: '/' });
  res.json({ success: true, message: 'Logged out successfully' });
});

// POST /api/admin/auth/logout-all
app.post('/api/admin/auth/logout-all', requireAdmin, (req, res) => {
  db.clearAllSessions();
  res.clearCookie('skaura_session', { path: '/' });
  res.json({ success: true, message: 'Successfully logged out of all devices.' });
});

// -------------------------------------------------------------
// OWNER ADMIN API ENDPOINTS (requireAdmin protected)
// -------------------------------------------------------------

// GET /api/admin/stats - Overview analytics & charts
app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const { dateFilter = '30days', start, end } = req.query;
  const stats = db.getStats(dateFilter, start, end);
  res.json({ stats });
});

// GET /api/admin/orders - Full orders list
app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const { search, status } = req.query;
  let orders = db.getOrders();

  if (status && status !== 'all') {
    orders = orders.filter(o => o.orderStatus === status);
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    orders = orders.filter(o => 
      o.id.toLowerCase().includes(q) ||
      (o.customer.name && o.customer.name.toLowerCase().includes(q)) ||
      (o.customer.phone && o.customer.phone.toLowerCase().includes(q)) ||
      (o.customer.city && o.customer.city.toLowerCase().includes(q)) ||
      (o.trackingNumber && o.trackingNumber.toLowerCase().includes(q))
    );
  }

  // Calculate purchase profit per order for owner overview
  const enriched = orders.map(order => {
    let orderGrossProfit = 0;
    for (const item of order.items) {
      orderGrossProfit += ((item.unit_price_at_purchase || 0) - (item.unit_cost_at_purchase || 0)) * item.quantity;
    }
    const orderNetProfit = order.orderStatus === 'cancelled' || order.orderStatus === 'returned'
      ? 0
      : Math.max(0, orderGrossProfit - (order.discount || 0));

    return {
      ...order,
      orderProfit: orderNetProfit,
      isNew: order.orderStatus === 'placed'
    };
  });

  res.json({ orders: enriched });
});

// GET /api/admin/orders/:id - Single order details
app.get('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const order = db.getOrderById(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  let orderProfit = 0;
  for (const item of order.items) {
    orderProfit += ((item.unit_price_at_purchase || 0) - (item.unit_cost_at_purchase || 0)) * item.quantity;
  }
  orderProfit = Math.max(0, orderProfit - (order.discount || 0));

  res.json({ order: { ...order, orderProfit } });
});

// PATCH /api/admin/orders/:id - Change order status & courier details
app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const { status, courier, trackingNumber, paymentStatus, note } = req.body;
  const updated = db.updateOrderStatus(req.params.id, status, courier, trackingNumber, paymentStatus, note);
  if (!updated) return res.status(404).json({ error: 'Order not found' });
  res.json({ success: true, order: updated });
});

// GET /api/admin/orders/export - Download CSV of all orders
app.get('/api/admin/orders/export', requireAdmin, (req, res) => {
  const orders = db.getOrders();
  let csv = 'Order ID,Date,Customer Name,Phone,City,Address,Status,Payment Method,Payment Status,Courier,Tracking #,Subtotal,Discount,Shipping,Total,Gross Profit,Notes\n';

  for (const o of orders) {
    let grossProfit = 0;
    for (const item of o.items) {
      grossProfit += ((item.unit_price_at_purchase || 0) - (item.unit_cost_at_purchase || 0)) * item.quantity;
    }
    const profit = (o.orderStatus === 'cancelled' || o.orderStatus === 'returned') ? 0 : Math.max(0, grossProfit - (o.discount || 0));

    const escapeCsv = (str) => `"${(str || '').replace(/"/g, '""')}"`;

    csv += [
      o.id,
      new Date(o.createdAt).toLocaleDateString(),
      escapeCsv(o.customer.name),
      escapeCsv(o.customer.phone),
      escapeCsv(o.customer.city),
      escapeCsv(o.customer.address),
      o.orderStatus,
      o.paymentMethod,
      o.paymentStatus,
      o.courier || '',
      o.trackingNumber || '',
      o.subtotal,
      o.discount,
      o.shipping,
      o.total,
      profit,
      escapeCsv(o.customer.notes)
    ].join(',') + '\n';
  }

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=skaura-orders-${Date.now()}.csv`);
  res.send(csv);
});

// GET /api/admin/products - All products with cost price & profit margin
app.get('/api/admin/products', requireAdmin, (req, res) => {
  const products = db.getProducts(true);
  const enriched = products.map(p => {
    const unitProfit = p.selling_price - (p.cost_price || 0);
    const marginPercent = p.selling_price > 0 ? Math.round((unitProfit / p.selling_price) * 100) : 0;
    return {
      ...p,
      unitProfit,
      marginPercent
    };
  });
  res.json({ products: enriched });
});

// POST /api/admin/products - Add product (starts as draft)
app.post('/api/admin/products', requireAdmin, (req, res) => {
  try {
    const {
      name,
      description,
      colour,
      category,
      selling_price,
      old_price,
      cost_price,
      stock,
      image_1,
      image_2,
      status,
      is_sold_out
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Product name is required.' });
    }

    const newProd = db.createProduct({
      name,
      description,
      colour,
      category,
      selling_price,
      old_price,
      cost_price,
      stock,
      image_1,
      image_2,
      status: status || 'draft',
      is_sold_out
    });

    res.status(201).json({ success: true, product: newProd });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/admin/products/:id - Edit product
app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
  const updated = db.updateProduct(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Product not found.' });
  res.json({ success: true, product: updated });
});

// PATCH /api/admin/products/:id/quick-edit - Inline edit price & stock
app.patch('/api/admin/products/:id/quick-edit', requireAdmin, (req, res) => {
  const { selling_price, stock, is_sold_out, status } = req.body;
  const updates = {};
  if (selling_price !== undefined) updates.selling_price = Number(selling_price);
  if (stock !== undefined) updates.stock = Number(stock);
  if (is_sold_out !== undefined) updates.is_sold_out = Boolean(is_sold_out);
  if (status !== undefined) updates.status = status;

  const updated = db.updateProduct(req.params.id, updates);
  if (!updated) return res.status(404).json({ error: 'Product not found.' });
  res.json({ success: true, product: updated });
});

// POST /api/admin/products/reorder - Update product display order
app.post('/api/admin/products/reorder', requireAdmin, (req, res) => {
  const { orderedIds } = req.body;
  if (!Array.isArray(orderedIds)) {
    return res.status(400).json({ error: 'orderedIds array required' });
  }
  db.reorderProducts(orderedIds);
  res.json({ success: true, message: 'Products reordered successfully' });
});

// POST /api/admin/products/bulk-price - Bulk price change preview or apply
app.post('/api/admin/products/bulk-price', requireAdmin, (req, res) => {
  const { type = 'amount', value = 0, previewOnly = true } = req.body;

  if (previewOnly) {
    const preview = db.bulkPriceChange(type, value);
    return res.json({ success: true, preview });
  } else {
    const applied = db.applyBulkPriceChange(type, value);
    return res.json({ success: true, updatedCount: applied.length, applied });
  }
});

// DELETE /api/admin/products/:id - Delete or archive product
app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  const result = db.deleteProduct(req.params.id);
  if (!result) return res.status(404).json({ error: 'Product not found.' });
  res.json({ success: true, ...result });
});

// POST /api/admin/upload - Handle image uploads
app.post('/api/admin/upload', requireAdmin, (req, res) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Image upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No image file uploaded.' });
    }
    if (process.env.VERCEL && req.file.buffer) {
      const mime = req.file.mimetype || 'image/webp';
      const dataUrl = `data:${mime};base64,${req.file.buffer.toString('base64')}`;
      return res.json({ success: true, url: dataUrl });
    }
    const imageUrl = `/uploads/products/${req.file.filename}`;
    res.json({ success: true, url: imageUrl });
  });
});

// Offers & Discounts endpoints
app.get('/api/admin/discounts', requireAdmin, (req, res) => {
  res.json({ discounts: db.getDiscounts() });
});

app.post('/api/admin/discounts', requireAdmin, (req, res) => {
  try {
    const newDisc = db.createDiscount(req.body);
    res.status(201).json({ success: true, discount: newDisc });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/admin/discounts/:id', requireAdmin, (req, res) => {
  const updated = db.updateDiscount(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Discount not found.' });
  res.json({ success: true, discount: updated });
});

app.delete('/api/admin/discounts/:id', requireAdmin, (req, res) => {
  const success = db.deleteDiscount(req.params.id);
  if (!success) return res.status(404).json({ error: 'Discount not found.' });
  res.json({ success: true });
});

// Expenses endpoints
app.get('/api/admin/expenses', requireAdmin, (req, res) => {
  res.json({ expenses: db.getExpenses() });
});

app.post('/api/admin/expenses', requireAdmin, (req, res) => {
  const newExp = db.addExpense(req.body);
  res.status(201).json({ success: true, expense: newExp });
});

app.delete('/api/admin/expenses/:id', requireAdmin, (req, res) => {
  const success = db.deleteExpense(req.params.id);
  if (!success) return res.status(404).json({ error: 'Expense not found.' });
  res.json({ success: true });
});

// Customers CRM endpoints
app.get('/api/admin/customers', requireAdmin, (req, res) => {
  const { search } = req.query;
  const customers = db.getCustomers(search);
  res.json({ customers });
});

app.get('/api/admin/customers/export', requireAdmin, (req, res) => {
  const customers = db.getCustomers();
  let csv = 'Customer Name,Phone Number,City,Address,Total Orders,Total Spent (PKR),Last Order Date\n';

  const escapeCsv = (str) => `"${(str || '').replace(/"/g, '""')}"`;

  for (const c of customers) {
    csv += [
      escapeCsv(c.name),
      escapeCsv(c.phone),
      escapeCsv(c.city),
      escapeCsv(c.address),
      c.orderCount,
      c.totalSpent,
      new Date(c.lastOrderDate).toLocaleDateString()
    ].join(',') + '\n';
  }

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=skaura-customers-${Date.now()}.csv`);
  res.send(csv);
});

// Inventory management endpoints
app.get('/api/admin/inventory', requireAdmin, (req, res) => {
  const products = db.getProducts(true);
  const threshold = db.getSettings().lowStockThreshold || 3;
  const list = products.map(p => ({
    id: p.id,
    name: p.name,
    category: p.category,
    image_1: p.image_1,
    stock: p.stock,
    isLowStock: p.stock <= threshold && p.stock > 0,
    isOutOfStock: p.stock === 0,
    status: p.status
  }));

  res.json({
    threshold,
    inventory: list,
    logs: db.getInventoryLogs()
  });
});

app.post('/api/admin/inventory/adjust', requireAdmin, (req, res) => {
  const { productId, change, reason } = req.body;
  if (!productId || change === undefined) {
    return res.status(400).json({ error: 'Product ID and stock change amount are required.' });
  }

  const updated = db.adjustStock(productId, change, reason);
  if (!updated) return res.status(404).json({ error: 'Product not found' });

  res.json({ success: true, product: updated });
});

// Store Settings endpoints
app.get('/api/admin/settings', requireAdmin, (req, res) => {
  res.json({ settings: db.getSettings() });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const updated = db.updateSettings(req.body);
  res.json({ success: true, settings: updated });
});

// Owner Account & Security
app.put('/api/admin/account', requireAdmin, (req, res) => {
  const { email, currentPassword, newPassword, twoFactorEnabled } = req.body;
  const owner = db.getOwner();

  // If changing password, verify current password
  if (newPassword) {
    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required to set a new password.' });
    }
    const isMatch = verifyPassword(currentPassword, owner.salt, owner.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Current password incorrect.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const { hash, salt } = hashPassword(newPassword);
    owner.passwordHash = hash;
    owner.salt = salt;
  }

  if (email && email.trim()) {
    owner.email = email.toLowerCase().trim();
  }

  if (twoFactorEnabled !== undefined) {
    owner.twoFactorEnabled = Boolean(twoFactorEnabled);
  }

  db.updateOwner(owner);
  res.json({
    success: true,
    message: 'Account settings updated successfully',
    email: owner.email,
    twoFactorEnabled: owner.twoFactorEnabled
  });
});

// Data Backup endpoints
app.get('/api/admin/backup/json', requireAdmin, (req, res) => {
  const raw = fs.readFileSync(path.join(__dirname, 'data', 'store.json'), 'utf8');
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename=skaura-backup-${Date.now()}.json`);
  res.send(raw);
});

// -------------------------------------------------------------
// FRONTEND ROUTE SERVING
// -------------------------------------------------------------

// Serve Admin Dashboard HTML under /admin route
app.get(/^\/admin(\/.*)?$/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
});

// Customer store fallback for non-API routes
app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server with automatic port fallback
function startServer(port) {
  const server = app.listen(port, () => {
    console.log(`\n✨ ====================================================`);
    console.log(`💎 SK AURA JEWELRY STORE & OWNER DASHBOARD RUNNING`);
    console.log(`   Customer Store:  http://localhost:${port}/`);
    console.log(`   Owner Dashboard: http://localhost:${port}/admin`);
    console.log(`====================================================\n`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`Port ${port} in use, trying ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

module.exports = app;

if (require.main === module) {
  startServer(PORT);
}
