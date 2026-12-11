const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ORIGINAL_DB_PATH = path.join(__dirname, 'store.json');
const DB_PATH = process.env.VERCEL
  ? path.join('/tmp', 'store.json')
  : ORIGINAL_DB_PATH;

// Password hashing utilities using Node.js crypto
function hashPassword(password, salt) {
  if (!salt) {
    salt = crypto.randomBytes(16).toString('hex');
  }
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, salt, hash) {
  const computedHash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(computedHash, 'hex'), Buffer.from(hash, 'hex'));
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const email = (process.env.OWNER_EMAIL || 'owner@skaura.com').toLowerCase().trim();
  const pass = process.env.OWNER_PASSWORD || 'admin123456';
  return crypto.createHash('sha256').update(`skaura_hmac_${email}_${pass}`).digest('hex');
}

function createSignedSessionToken(email, durationMs) {
  const now = Date.now();
  const payload = {
    email: (email || 'owner@skaura.com').toLowerCase().trim(),
    iat: now,
    exp: now + durationMs,
    jti: crypto.randomBytes(8).toString('hex')
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySignedSessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp <= Date.now()) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

// Default initial state
function getDefaultData() {
  const defaultSalt = crypto.randomBytes(16).toString('hex');
  const initialPassword = process.env.OWNER_PASSWORD || 'admin123456';
  const initialEmail = (process.env.OWNER_EMAIL || 'owner@skaura.com').toLowerCase().trim();
  const { hash } = hashPassword(initialPassword, defaultSalt);

  const now = new Date();
  const daysAgo = (d) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();

  return {
    owner: {
      email: initialEmail,
      passwordHash: hash,
      salt: defaultSalt,
      twoFactorEnabled: false,
      twoFactorCode: null,
      twoFactorExpires: null,
      resetToken: null,
      resetExpires: null,
      failedAttempts: 0,
      lockoutUntil: null,
      sessions: [] // [{ token, createdAt, expiresAt, userAgent, ip }]
    },
    settings: {
      storeName: 'SK Aura Jewelry',
      heroTagline: 'Handcrafted Everyday Luxury & Anti-Tarnish Gold Jewellery',
      announcementBar: 'Free shipping all across Pakistan on orders above Rs 1,500',
      announcementEnabled: true,
      announcementTheme: 'gold',
      announcementCustomBg: '#C5A059',
      announcementCustomText: '#1A1A1A',
      shippingFee: 150,
      freeShippingThreshold: 1500,
      lowStockThreshold: 3,
      whatsappNumber: '+923001234567',
      instagramLink: 'https://instagram.com/skaura.jewelry',
      aboutText: 'SK Aura Jewelry creates timeless, waterproof, hypoallergenic everyday jewelry crafted with radiant 18K gold plating. Designed for effortless stacking, lasting shine, and daily elegance.',
      codEnabled: true,
      bankDepositEnabled: true,
      bankDetails: {
        bankName: 'Meezan Bank Ltd',
        accountTitle: 'SK Aura Jewelry',
        accountNumber: '0101-0203040506',
        iban: 'PK00MEZN01010203040506',
        instructions: 'Please transfer the exact amount and send screenshot of payment receipt with your Order ID to our WhatsApp.'
      }
    },
    products: [
      {
        id: 'prod_1',
        name: 'Aura Herringbone Chain Bracelet',
        description: 'Sleek 18k gold-plated flat herringbone chain bracelet. Anti-tarnish, water-resistant, and perfect for pairing or wearing solo.',
        colour: '18K Gold',
        category: 'Bracelets',
        selling_price: 599,
        old_price: 750,
        cost_price: 260,
        stock: 14,
        image_1: '/uploads/products/bracelet-flatlay.jpg',
        image_2: '/uploads/products/bracelet-wrist.jpg',
        is_sold_out: false,
        status: 'published',
        is_archived: false,
        sort_order: 1,
        sale_start: null,
        sale_end: null,
        createdAt: daysAgo(20),
        updatedAt: daysAgo(2)
      },
      {
        id: 'prod_2',
        name: 'Eternity Micro-Pavé Band Ring',
        description: 'Delicate gold band encrusted with shimmering cubic zirconia micro-stones. Hypoallergenic and comfortable for daily wear.',
        colour: '18K Gold',
        category: 'Rings',
        selling_price: 499,
        old_price: 650,
        cost_price: 210,
        stock: 8,
        image_1: '/uploads/products/ring-flatlay.jpg',
        image_2: '/uploads/products/ring-finger.jpg',
        is_sold_out: false,
        status: 'published',
        is_archived: false,
        sort_order: 2,
        sale_start: null,
        sale_end: null,
        createdAt: daysAgo(18),
        updatedAt: daysAgo(1)
      },
      {
        id: 'prod_3',
        name: 'Celestial Bloom Pendant Necklace',
        description: 'Intricately detailed floral bloom pendant suspended on a fine 18-inch gold link chain. Ideal for layering and everyday grace.',
        colour: '18K Gold',
        category: 'Necklaces',
        selling_price: 699,
        old_price: 850,
        cost_price: 290,
        stock: 12,
        image_1: '/uploads/products/necklace-flatlay.jpg',
        image_2: '/uploads/products/necklace-model.jpg',
        is_sold_out: false,
        status: 'published',
        is_archived: false,
        sort_order: 3,
        sale_start: null,
        sale_end: null,
        createdAt: daysAgo(15),
        updatedAt: daysAgo(1)
      },
      {
        id: 'prod_4',
        name: 'Aura Petite Sculpted Hoops',
        description: 'Classy chunky lightweight hoop earrings with secure click-top closure. Crafted in 18k gold finish for effortless shine.',
        colour: '18K Gold',
        category: 'Earrings',
        selling_price: 549,
        old_price: 700,
        cost_price: 230,
        stock: 4,
        image_1: '/uploads/products/ring-flatlay.jpg',
        image_2: '/uploads/products/ring-finger.jpg',
        is_sold_out: false,
        status: 'published',
        is_archived: false,
        sort_order: 4,
        sale_start: null,
        sale_end: null,
        createdAt: daysAgo(10),
        updatedAt: daysAgo(3)
      }
    ],
    discounts: [
      {
        id: 'disc_1',
        code: 'AURA10',
        type: 'percent',
        value: 10,
        minOrder: 1000,
        startDate: null,
        endDate: null,
        usageLimit: 100,
        usedCount: 2,
        isActive: true,
        createdAt: daysAgo(15)
      },
      {
        id: 'disc_2',
        code: 'SAVE100',
        type: 'fixed',
        value: 100,
        minOrder: 800,
        startDate: null,
        endDate: null,
        usageLimit: 50,
        usedCount: 1,
        isActive: true,
        createdAt: daysAgo(12)
      }
    ],
    orders: [
      {
        id: 'SKA-1001',
        customer: {
          name: 'Ayesha Khan',
          phone: '0301-2345678',
          city: 'Lahore',
          address: 'House 42, Street 8, DHA Phase 5',
          notes: 'Please call before arriving'
        },
        items: [
          {
            productId: 'prod_1',
            name: 'Aura Herringbone Chain Bracelet',
            image: '/uploads/products/bracelet-flatlay.jpg',
            colour: '18K Gold',
            quantity: 2,
            unit_price_at_purchase: 599,
            unit_cost_at_purchase: 260,
            total_price: 1198
          },
          {
            productId: 'prod_2',
            name: 'Eternity Micro-Pavé Band Ring',
            image: '/uploads/products/ring-flatlay.jpg',
            colour: '18K Gold',
            quantity: 1,
            unit_price_at_purchase: 499,
            unit_cost_at_purchase: 210,
            total_price: 499
          }
        ],
        subtotal: 1697,
        discount: 169.7,
        discountCode: 'AURA10',
        shipping: 0,
        total: 1527.3,
        paymentMethod: 'cod',
        paymentStatus: 'paid',
        orderStatus: 'delivered',
        courier: 'TCS',
        trackingNumber: 'TCS-98421034',
        history: [
          { status: 'placed', timestamp: daysAgo(6), note: 'Order placed by customer' },
          { status: 'confirmed', timestamp: daysAgo(5), note: 'Order confirmed with customer via WhatsApp' },
          { status: 'shipped', timestamp: daysAgo(4), note: 'Dispatched via TCS tracking TCS-98421034' },
          { status: 'delivered', timestamp: daysAgo(2), note: 'Package delivered and payment collected' }
        ],
        createdAt: daysAgo(6),
        updatedAt: daysAgo(2)
      },
      {
        id: 'SKA-1002',
        customer: {
          name: 'Fatima Zahra',
          phone: '0321-9876543',
          city: 'Karachi',
          address: 'Apartment 4B, Clifton Block 4',
          notes: 'Leave at gate if not home'
        },
        items: [
          {
            productId: 'prod_3',
            name: 'Celestial Bloom Pendant Necklace',
            image: '/uploads/products/necklace-flatlay.jpg',
            colour: '18K Gold',
            quantity: 1,
            unit_price_at_purchase: 699,
            unit_cost_at_purchase: 290,
            total_price: 699
          }
        ],
        subtotal: 699,
        discount: 0,
        discountCode: null,
        shipping: 150,
        total: 849,
        paymentMethod: 'bank_deposit',
        paymentStatus: 'receipt_received',
        orderStatus: 'shipped',
        courier: 'Leopards',
        trackingNumber: 'LEO-4482109',
        history: [
          { status: 'placed', timestamp: daysAgo(3), note: 'Order placed by customer' },
          { status: 'confirmed', timestamp: daysAgo(2), note: 'Payment verified via Meezan bank deposit' },
          { status: 'shipped', timestamp: daysAgo(1), note: 'Dispatched via Leopards tracking LEO-4482109' }
        ],
        createdAt: daysAgo(3),
        updatedAt: daysAgo(1)
      },
      {
        id: 'SKA-1003',
        customer: {
          name: 'Mariam Ahmed',
          phone: '0333-5551234',
          city: 'Islamabad',
          address: 'House 19, Street 4, Sector F-7/2',
          notes: ''
        },
        items: [
          {
            productId: 'prod_1',
            name: 'Aura Herringbone Chain Bracelet',
            image: '/uploads/products/bracelet-flatlay.jpg',
            colour: '18K Gold',
            quantity: 1,
            unit_price_at_purchase: 599,
            unit_cost_at_purchase: 260,
            total_price: 599
          },
          {
            productId: 'prod_4',
            name: 'Aura Petite Sculpted Hoops',
            image: '/uploads/products/ring-flatlay.jpg',
            colour: '18K Gold',
            quantity: 1,
            unit_price_at_purchase: 549,
            unit_cost_at_purchase: 230,
            total_price: 549
          }
        ],
        subtotal: 1148,
        discount: 100,
        discountCode: 'SAVE100',
        shipping: 150,
        total: 1198,
        paymentMethod: 'cod',
        paymentStatus: 'unpaid',
        orderStatus: 'placed',
        courier: null,
        trackingNumber: null,
        history: [
          { status: 'placed', timestamp: daysAgo(0.5), note: 'Order placed by customer' }
        ],
        createdAt: daysAgo(0.5),
        updatedAt: daysAgo(0.5)
      }
    ],
    expenses: [
      {
        id: 'exp_1',
        date: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        category: 'Packaging',
        amount: 800,
        note: 'Custom velvet pouches & gold foil shipping boxes',
        createdAt: daysAgo(10)
      },
      {
        id: 'exp_2',
        date: new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        category: 'Ad Spend',
        amount: 1200,
        note: 'Instagram & TikTok sponsored catalog ad campaign',
        createdAt: daysAgo(4)
      }
    ],
    inventoryLogs: [
      {
        id: 'log_1',
        productId: 'prod_1',
        productName: 'Aura Herringbone Chain Bracelet',
        change: 15,
        newStock: 15,
        reason: 'Initial stock intake from workshop',
        timestamp: daysAgo(20)
      },
      {
        id: 'log_2',
        productId: 'prod_1',
        productName: 'Aura Herringbone Chain Bracelet',
        change: -1,
        newStock: 14,
        reason: 'Order #SKA-1003 placed',
        timestamp: daysAgo(0.5)
      }
    ]
  };
}

class StoreDB {
  constructor() {
    this.data = null;
    this.init();
  }

  init() {
    if (process.env.VERCEL && !fs.existsSync(DB_PATH) && fs.existsSync(ORIGINAL_DB_PATH)) {
      try {
        fs.copyFileSync(ORIGINAL_DB_PATH, DB_PATH);
      } catch (e) {
        console.error('Error copying db to /tmp:', e);
      }
    }
    if (!fs.existsSync(DB_PATH)) {
      this.data = getDefaultData();
      this.saveSync();
      console.log('✅ Created fresh database at:', DB_PATH);
    } else {
      try {
        const raw = fs.readFileSync(DB_PATH, 'utf8');
        this.data = JSON.parse(raw);
        // Ensure all required top-level collections exist
        const defaults = getDefaultData();
        for (const key of Object.keys(defaults)) {
          if (!this.data[key]) {
            this.data[key] = defaults[key];
          }
        }
        if (this.data.owner) {
          this.data.owner.failedAttempts = 0;
          this.data.owner.lockoutUntil = null;
        }
      } catch (err) {
        console.error('Error reading DB, re-initializing with defaults:', err);
        this.data = getDefaultData();
        this.saveSync();
      }
    }
  }

  saveSync() {
    const jsonStr = JSON.stringify(this.data, null, 2);
    const tempPath = `${DB_PATH}.tmp`;
    try {
      fs.writeFileSync(tempPath, jsonStr, 'utf8');
      fs.renameSync(tempPath, DB_PATH);
    } catch (err) {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch (_) {}
      try {
        // Fallback direct write on Windows if renameSync hits EPERM/EBUSY
        fs.writeFileSync(DB_PATH, jsonStr, 'utf8');
      } catch (writeErr) {
        console.warn('saveSync warning (read-only environment):', writeErr.message);
      }
    }
  }

  // --- Owner & Auth Methods ---
  getOwner() {
    return this.data.owner;
  }

  updateOwner(updates) {
    Object.assign(this.data.owner, updates);
    this.saveSync();
    return this.data.owner;
  }

  addSession(session) {
    // Keep sessions array tidy: clean up expired sessions
    const now = Date.now();
    this.data.owner.sessions = (this.data.owner.sessions || []).filter(s => s.expiresAt > now);
    this.data.owner.sessions.push(session);
    this.saveSync();
  }

  findSession(token) {
    if (!token) return null;
    const now = Date.now();
    const session = (this.data.owner.sessions || []).find(s => s.token === token && s.expiresAt > now);
    if (session) return session;

    // Fallback to stateless HMAC token verification (essential for Vercel serverless instances)
    const payload = verifySignedSessionToken(token);
    if (!payload) return null;
    const invalidBefore = this.data.owner.sessionsInvalidBefore || 0;
    if (payload.iat < invalidBefore) return null;

    return {
      token,
      createdAt: payload.iat,
      expiresAt: payload.exp,
      stateless: true
    };
  }

  removeSession(token) {
    this.data.owner.sessions = (this.data.owner.sessions || []).filter(s => s.token !== token);
    this.saveSync();
  }

  clearAllSessions() {
    this.data.owner.sessions = [];
    this.data.owner.sessionsInvalidBefore = Date.now();
    this.saveSync();
  }

  // --- Settings ---
  getSettings() {
    return this.data.settings;
  }

  updateSettings(updates) {
    this.data.settings = { ...this.data.settings, ...updates };
    this.saveSync();
    return this.data.settings;
  }

  // --- Products ---
  getProducts(includePrivate = false) {
    // If not private (customer store), filter published and not archived
    let list = this.data.products;
    if (!includePrivate) {
      list = list.filter(p => !p.is_archived && p.status === 'published');
    } else {
      list = list.filter(p => !p.is_archived); // for admin, show all non-permanently deleted
    }

    // Sort by sort_order ascending
    list.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

    if (!includePrivate) {
      // Strip cost_price for public view
      return list.map(p => {
        const copy = { ...p };
        delete copy.cost_price;
        return copy;
      });
    }

    return list;
  }

  getProductById(id, includePrivate = false) {
    const product = this.data.products.find(p => p.id === id);
    if (!product) return null;
    if (!includePrivate) {
      const copy = { ...product };
      delete copy.cost_price;
      return copy;
    }
    return product;
  }

  createProduct(productData) {
    const id = `prod_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const maxSort = this.data.products.reduce((max, p) => Math.max(max, p.sort_order || 0), 0);
    const stockNum = Math.max(0, Number(productData.stock) || 0);
    const oldPriceNum = Number(productData.old_price);
    const newProduct = {
      id,
      name: (productData.name || 'Untitled Product').trim(),
      description: (productData.description || '').trim(),
      colour: (productData.colour || '18K Gold').trim(),
      category: productData.category || 'Bracelets',
      selling_price: Math.max(0, Number(productData.selling_price) || 0),
      old_price: oldPriceNum > 0 ? oldPriceNum : null,
      cost_price: Math.max(0, Number(productData.cost_price) || 0),
      stock: stockNum,
      image_1: productData.image_1 || '/uploads/products/bracelet-flatlay.jpg',
      image_2: productData.image_2 || productData.image_1 || '/uploads/products/bracelet-wrist.jpg',
      is_sold_out: Boolean(productData.is_sold_out) || stockNum <= 0,
      status: productData.status === 'published' ? 'published' : 'draft',
      is_archived: false,
      sort_order: maxSort + 1,
      sale_start: productData.sale_start || null,
      sale_end: productData.sale_end || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.data.products.push(newProduct);

    // Record initial inventory log
    this.addInventoryLog(newProduct.id, newProduct.name, newProduct.stock, 'Initial product creation');

    this.saveSync();
    return newProduct;
  }

  updateProduct(id, updates) {
    const index = this.data.products.findIndex(p => p.id === id);
    if (index === -1) return null;

    const oldProduct = this.data.products[index];

    // Check if stock changed directly
    if (updates.stock !== undefined && Number(updates.stock) !== oldProduct.stock) {
      const diff = Number(updates.stock) - oldProduct.stock;
      this.addInventoryLog(oldProduct.id, oldProduct.name, diff, updates.stockReason || 'Manual edit in product form');
    }

    const updated = {
      ...oldProduct,
      ...updates,
      updatedAt: new Date().toISOString()
    };

    if (updates.stock !== undefined) {
      updated.stock = Math.max(0, Number(updates.stock));
      if (updated.stock === 0) {
        updated.is_sold_out = true;
      }
    }

    this.data.products[index] = updated;
    this.saveSync();
    return updated;
  }

  deleteProduct(id) {
    const index = this.data.products.findIndex(p => p.id === id);
    if (index === -1) return false;

    // Check if product is referenced in any existing order
    const appearsInOrder = this.data.orders.some(o => 
      (o.items || []).some(item => item.productId === id)
    );

    if (appearsInOrder) {
      // Archive instead of destroying history
      this.data.products[index].is_archived = true;
      this.data.products[index].status = 'draft';
      this.data.products[index].updatedAt = new Date().toISOString();
      this.saveSync();
      return { archived: true, message: 'Product archived because it exists in past orders.' };
    } else {
      this.data.products.splice(index, 1);
      this.saveSync();
      return { deleted: true, message: 'Product permanently removed.' };
    }
  }

  reorderProducts(orderedIds) {
    orderedIds.forEach((id, index) => {
      const prod = this.data.products.find(p => p.id === id);
      if (prod) {
        prod.sort_order = index + 1;
      }
    });
    this.saveSync();
    return true;
  }

  bulkPriceChange(type, value) {
    // type: 'amount' | 'percent'
    // value: number (+/-)
    const preview = [];
    const numVal = Number(value);

    for (const prod of this.data.products) {
      if (prod.is_archived) continue;
      let newPrice = prod.selling_price;
      if (type === 'amount') {
        newPrice = Math.max(0, Math.round(prod.selling_price + numVal));
      } else if (type === 'percent') {
        newPrice = Math.max(0, Math.round(prod.selling_price * (1 + numVal / 100)));
      }
      preview.push({
        id: prod.id,
        name: prod.name,
        old_price: prod.selling_price,
        new_price: newPrice,
        cost_price: prod.cost_price
      });
    }

    return preview;
  }

  applyBulkPriceChange(type, value) {
    const preview = this.bulkPriceChange(type, value);
    for (const item of preview) {
      const prod = this.data.products.find(p => p.id === item.id);
      if (prod) {
        prod.selling_price = item.new_price;
        prod.updatedAt = new Date().toISOString();
      }
    }
    this.saveSync();
    return preview;
  }

  // --- Orders ---
  getOrders() {
    // Sort newest first
    const list = [...this.data.orders];
    list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return list;
  }

  getOrderById(id) {
    return this.data.orders.find(o => o.id === id) || null;
  }

  createOrder(orderData) {
    // Generate Order ID: SKA-1004, etc.
    const lastNum = this.data.orders.reduce((max, o) => {
      const match = (o.id || '').match(/SKA-(\d+)/);
      return match ? Math.max(max, parseInt(match[1], 10)) : max;
    }, 1000);
    const newOrderId = `SKA-${lastNum + 1}`;

    // Verify stock and prepare items with purchase snapshots
    const validatedItems = [];
    let subtotal = 0;

    for (const cartItem of orderData.items) {
      const prod = this.data.products.find(p => p.id === cartItem.productId && !p.is_archived);
      if (!prod) {
        throw new Error(`Product not found: ${cartItem.productId}`);
      }
      if (prod.stock < cartItem.quantity) {
        throw new Error(`Insufficient stock for ${prod.name}. Available: ${prod.stock}`);
      }

      // CRITICAL: Copy price and cost at purchase time!
      const unitPrice = prod.selling_price;
      const unitCost = prod.cost_price;
      const itemTotal = unitPrice * cartItem.quantity;
      subtotal += itemTotal;

      validatedItems.push({
        productId: prod.id,
        name: prod.name,
        image: prod.image_1,
        colour: prod.colour,
        quantity: cartItem.quantity,
        unit_price_at_purchase: unitPrice,
        unit_cost_at_purchase: unitCost,
        total_price: itemTotal
      });

      // Deduct stock
      prod.stock = Math.max(0, prod.stock - cartItem.quantity);
      if (prod.stock === 0) {
        prod.is_sold_out = true;
      }
      prod.updatedAt = new Date().toISOString();

      // Log inventory deduction
      this.addInventoryLog(prod.id, prod.name, -cartItem.quantity, `Customer order #${newOrderId}`);
    }

    // Calculate discount
    let discountAmount = 0;
    let appliedCode = null;
    if (orderData.discountCode) {
      const disc = this.data.discounts.find(d => 
        d.code.toUpperCase() === orderData.discountCode.toUpperCase() && d.isActive
      );
      if (disc) {
        const now = new Date();
        const startValid = !disc.startDate || new Date(disc.startDate) <= now;
        const endValid = !disc.endDate || new Date(disc.endDate) >= now;
        const limitValid = !disc.usageLimit || disc.usedCount < disc.usageLimit;
        const minValid = !disc.minOrder || subtotal >= disc.minOrder;

        if (startValid && endValid && limitValid && minValid) {
          appliedCode = disc.code;
          if (disc.type === 'percent') {
            discountAmount = Math.round((subtotal * disc.value) / 100);
          } else {
            discountAmount = Math.min(subtotal, disc.value);
          }
          disc.usedCount = (disc.usedCount || 0) + 1;
        }
      }
    }

    // Shipping calculation
    const settings = this.data.settings;
    let shipping = (subtotal - discountAmount) >= settings.freeShippingThreshold ? 0 : settings.shippingFee;

    const total = Math.max(0, subtotal - discountAmount + shipping);

    const newOrder = {
      id: newOrderId,
      customer: {
        name: (orderData.customer.name || '').trim(),
        phone: (orderData.customer.phone || '').trim(),
        city: (orderData.customer.city || '').trim(),
        address: (orderData.customer.address || '').trim(),
        notes: (orderData.customer.notes || '').trim()
      },
      items: validatedItems,
      subtotal,
      discount: discountAmount,
      discountCode: appliedCode,
      shipping,
      total,
      paymentMethod: orderData.paymentMethod || 'cod',
      paymentStatus: 'unpaid',
      orderStatus: 'placed',
      courier: null,
      trackingNumber: null,
      history: [
        {
          status: 'placed',
          timestamp: new Date().toISOString(),
          note: 'Order placed by customer via store'
        }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.data.orders.push(newOrder);
    this.saveSync();
    return newOrder;
  }

  updateOrderStatus(orderId, newStatus, courier, trackingNumber, paymentStatus, note) {
    const order = this.data.orders.find(o => o.id === orderId);
    if (!order) return null;

    const previousStatus = order.orderStatus;
    const isNowCancelledOrReturned = newStatus === 'cancelled' || newStatus === 'returned';
    const wasCancelledOrReturned = previousStatus === 'cancelled' || previousStatus === 'returned';

    // When an order is cancelled or returned, put the stock back!
    if (isNowCancelledOrReturned && !wasCancelledOrReturned) {
      for (const item of order.items) {
        const prod = this.data.products.find(p => p.id === item.productId);
        if (prod) {
          prod.stock += item.quantity;
          if (prod.stock > 0) prod.is_sold_out = false;
          prod.updatedAt = new Date().toISOString();
          this.addInventoryLog(prod.id, prod.name, item.quantity, `Stock restored from ${newStatus} order #${order.id}`);
        }
      }
    } else if (!isNowCancelledOrReturned && wasCancelledOrReturned) {
      // If un-cancelled/returned back to an active state, re-deduct stock
      for (const item of order.items) {
        const prod = this.data.products.find(p => p.id === item.productId);
        if (prod) {
          prod.stock = Math.max(0, prod.stock - item.quantity);
          if (prod.stock === 0) prod.is_sold_out = true;
          prod.updatedAt = new Date().toISOString();
          this.addInventoryLog(prod.id, prod.name, -item.quantity, `Stock deducted as order #${order.id} reopened`);
        }
      }
    }

    order.orderStatus = newStatus;
    if (courier !== undefined) order.courier = courier;
    if (trackingNumber !== undefined) order.trackingNumber = trackingNumber;
    if (paymentStatus !== undefined) order.paymentStatus = paymentStatus;
    order.updatedAt = new Date().toISOString();

    const historyEntry = {
      status: newStatus,
      timestamp: new Date().toISOString(),
      note: note || `Status changed to ${newStatus}${courier ? ` (${courier} - ${trackingNumber || 'Pending'})` : ''}`
    };
    order.history.push(historyEntry);

    this.saveSync();
    return order;
  }

  // --- Offers & Discounts ---
  getDiscounts() {
    return this.data.discounts;
  }

  createDiscount(discountData) {
    const id = `disc_${Date.now()}`;
    const newDisc = {
      id,
      code: (discountData.code || '').toUpperCase().trim(),
      type: discountData.type === 'fixed' ? 'fixed' : 'percent',
      value: Number(discountData.value) || 0,
      minOrder: Number(discountData.minOrder) || 0,
      startDate: discountData.startDate || null,
      endDate: discountData.endDate || null,
      usageLimit: discountData.usageLimit ? Number(discountData.usageLimit) : null,
      usedCount: 0,
      isActive: discountData.isActive !== false,
      createdAt: new Date().toISOString()
    };
    this.data.discounts.push(newDisc);
    this.saveSync();
    return newDisc;
  }

  updateDiscount(id, updates) {
    const disc = this.data.discounts.find(d => d.id === id);
    if (!disc) return null;
    if (updates.code) disc.code = updates.code.toUpperCase().trim();
    if (updates.type) disc.type = updates.type;
    if (updates.value !== undefined) disc.value = Number(updates.value);
    if (updates.minOrder !== undefined) disc.minOrder = Number(updates.minOrder);
    if (updates.startDate !== undefined) disc.startDate = updates.startDate;
    if (updates.endDate !== undefined) disc.endDate = updates.endDate;
    if (updates.usageLimit !== undefined) disc.usageLimit = updates.usageLimit ? Number(updates.usageLimit) : null;
    if (updates.isActive !== undefined) disc.isActive = Boolean(updates.isActive);
    this.saveSync();
    return disc;
  }

  deleteDiscount(id) {
    const idx = this.data.discounts.findIndex(d => d.id === id);
    if (idx === -1) return false;
    this.data.discounts.splice(idx, 1);
    this.saveSync();
    return true;
  }

  // --- Expenses ---
  getExpenses() {
    return this.data.expenses;
  }

  addExpense(expenseData) {
    const newExp = {
      id: `exp_${Date.now()}`,
      date: expenseData.date || new Date().toISOString().split('T')[0],
      category: expenseData.category || 'Other',
      amount: Number(expenseData.amount) || 0,
      note: expenseData.note || '',
      createdAt: new Date().toISOString()
    };
    this.data.expenses.push(newExp);
    this.saveSync();
    return newExp;
  }

  deleteExpense(id) {
    const idx = this.data.expenses.findIndex(e => e.id === id);
    if (idx === -1) return false;
    this.data.expenses.splice(idx, 1);
    this.saveSync();
    return true;
  }

  // --- Inventory Audit Logs & Adjustments ---
  getInventoryLogs() {
    const list = [...this.data.inventoryLogs];
    list.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    return list;
  }

  addInventoryLog(productId, productName, change, reason) {
    const log = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      productId,
      productName,
      change: Number(change),
      newStock: 0,
      reason: reason || 'Adjustment',
      timestamp: new Date().toISOString()
    };
    const prod = this.data.products.find(p => p.id === productId);
    if (prod) {
      log.newStock = prod.stock;
    }
    this.data.inventoryLogs.push(log);
    // keep last 500 logs
    if (this.data.inventoryLogs.length > 500) {
      this.data.inventoryLogs.shift();
    }
  }

  adjustStock(productId, change, reason) {
    const prod = this.data.products.find(p => p.id === productId);
    if (!prod) return null;
    const numChange = Number(change);
    prod.stock = Math.max(0, prod.stock + numChange);
    if (prod.stock === 0) prod.is_sold_out = true;
    else prod.is_sold_out = false;
    prod.updatedAt = new Date().toISOString();

    this.addInventoryLog(prod.id, prod.name, numChange, reason);
    this.saveSync();
    return prod;
  }

  // --- Profit and Dashboard Analytics ---
  // Formula: Profit = sum of (unit_price_at_purchase - unit_cost_at_purchase) x quantity
  // for delivered or non-cancelled orders, minus discounts.
  // Show cancelled and returned orders separately, never counted as profit.
  // Expenses subtracted for NET profit.
  getStats(dateFilter = '30days', customStart = null, customEnd = null) {
    const now = new Date();
    let startDate = new Date(0); // all time default
    let endDate = now;

    if (dateFilter === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (dateFilter === '7days') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (dateFilter === '30days') {
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (dateFilter === 'thisMonth') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (dateFilter === 'custom' && customStart) {
      startDate = new Date(customStart);
      if (customEnd) endDate = new Date(customEnd + 'T23:59:59.999Z');
    }

    // Filter orders within range
    const ordersInRange = this.data.orders.filter(o => {
      const orderDate = new Date(o.createdAt);
      return orderDate >= startDate && orderDate <= endDate;
    });

    let salesTotal = 0;
    let grossProfit = 0;
    let newOrdersWaiting = 0;
    let cancelledCount = 0;
    let cancelledTotal = 0;
    let returnedCount = 0;
    let returnedTotal = 0;
    let totalItemsSold = 0;

    const productSalesMap = {}; // for best sellers

    for (const order of ordersInRange) {
      const isCancelled = order.orderStatus === 'cancelled';
      const isReturned = order.orderStatus === 'returned';

      if (order.orderStatus === 'placed') {
        newOrdersWaiting++;
      }

      if (isCancelled) {
        cancelledCount++;
        cancelledTotal += order.total;
        continue; // Never counted as sales or profit
      }

      if (isReturned) {
        returnedCount++;
        returnedTotal += order.total;
        continue; // Never counted as sales or profit
      }

      // Valid order for sales & gross profit
      salesTotal += order.total;

      // Item profit calculation
      let orderItemProfit = 0;
      for (const item of order.items) {
        const itemGross = ((item.unit_price_at_purchase || 0) - (item.unit_cost_at_purchase || 0)) * item.quantity;
        orderItemProfit += itemGross;
        totalItemsSold += item.quantity;

        // Best sellers count
        if (!productSalesMap[item.productId]) {
          productSalesMap[item.productId] = {
            id: item.productId,
            name: item.name,
            image: item.image,
            quantity: 0,
            revenue: 0
          };
        }
        productSalesMap[item.productId].quantity += item.quantity;
        productSalesMap[item.productId].revenue += item.total_price;
      }

      // Minus discount given on order
      const orderProfit = Math.max(0, orderItemProfit - (order.discount || 0));
      grossProfit += orderProfit;
    }

    // Expenses in date range
    const expensesInRange = this.data.expenses.filter(e => {
      const expDate = new Date(e.date);
      return expDate >= startDate && expDate <= endDate;
    });
    const totalExpenses = expensesInRange.reduce((sum, e) => sum + e.amount, 0);

    const netProfit = grossProfit - totalExpenses;

    // Low stock count
    const lowStockThreshold = this.data.settings.lowStockThreshold || 3;
    const lowStockProducts = this.data.products.filter(p => !p.is_archived && p.stock <= lowStockThreshold);
    const lowStockCount = lowStockProducts.length;

    // Best sellers list sorted by quantity
    const bestSellers = Object.values(productSalesMap)
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    // 30 Days chart timeline (daily sales and profit for the last 30 days)
    const chartDays = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dateStr = d.toISOString().split('T')[0];
      const displayLabel = `${d.getDate()} ${d.toLocaleString('default', { month: 'short' })}`;

      // Filter day orders
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);

      let daySales = 0;
      let dayGrossProfit = 0;

      for (const order of this.data.orders) {
        if (order.orderStatus === 'cancelled' || order.orderStatus === 'returned') continue;
        const oDate = new Date(order.createdAt);
        if (oDate >= dayStart && oDate <= dayEnd) {
          daySales += order.total;
          let itemProfit = 0;
          for (const item of order.items) {
            itemProfit += ((item.unit_price_at_purchase || 0) - (item.unit_cost_at_purchase || 0)) * item.quantity;
          }
          dayGrossProfit += Math.max(0, itemProfit - (order.discount || 0));
        }
      }

      // Day expenses
      const dayExpenses = this.data.expenses
        .filter(e => e.date === dateStr)
        .reduce((sum, e) => sum + e.amount, 0);

      chartDays.push({
        date: dateStr,
        label: displayLabel,
        sales: daySales,
        profit: dayGrossProfit - dayExpenses
      });
    }

    // Also calculate today, this week, this month specifically for cards
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const calcPeriod = (start) => {
      let sales = 0;
      let profit = 0;
      for (const order of this.data.orders) {
        if (order.orderStatus === 'cancelled' || order.orderStatus === 'returned') continue;
        const oDate = new Date(order.createdAt);
        if (oDate >= start) {
          sales += order.total;
          let p = 0;
          for (const item of order.items) {
            p += ((item.unit_price_at_purchase || 0) - (item.unit_cost_at_purchase || 0)) * item.quantity;
          }
          profit += Math.max(0, p - (order.discount || 0));
        }
      }
      return { sales, profit };
    };

    return {
      dateFilter,
      salesTotal,
      grossProfit,
      totalExpenses,
      netProfit,
      newOrdersWaiting,
      totalOrdersCount: ordersInRange.length,
      totalItemsSold,
      cancelledCount,
      cancelledTotal,
      returnedCount,
      returnedTotal,
      lowStockCount,
      today: calcPeriod(todayStart),
      thisWeek: calcPeriod(weekStart),
      thisMonth: calcPeriod(monthStart),
      bestSellers,
      chartDays,
      expenses: expensesInRange
    };
  }

  // Customers CRM aggregated from orders
  getCustomers(search = '') {
    const customerMap = {};

    for (const order of this.data.orders) {
      const phone = (order.customer.phone || '').trim();
      const key = phone || order.customer.name.toLowerCase();

      if (!customerMap[key]) {
        customerMap[key] = {
          name: order.customer.name,
          phone: order.customer.phone,
          city: order.customer.city,
          address: order.customer.address,
          orderCount: 0,
          totalSpent: 0,
          lastOrderDate: order.createdAt,
          orders: []
        };
      }

      if (order.orderStatus !== 'cancelled') {
        customerMap[key].orderCount++;
        customerMap[key].totalSpent += order.total;
      }

      if (new Date(order.createdAt) > new Date(customerMap[key].lastOrderDate)) {
        customerMap[key].lastOrderDate = order.createdAt;
      }

      customerMap[key].orders.push({
        id: order.id,
        date: order.createdAt,
        total: order.total,
        status: order.orderStatus,
        itemCount: (order.items || []).reduce((sum, i) => sum + i.quantity, 0)
      });
    }

    let customers = Object.values(customerMap);

    if (search) {
      const q = search.toLowerCase();
      customers = customers.filter(c => 
        (c.name && c.name.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.city && c.city.toLowerCase().includes(q))
      );
    }

    customers.sort((a, b) => b.totalSpent - a.totalSpent);
    return customers;
  }
}

const db = new StoreDB();

module.exports = {
  db,
  hashPassword,
  verifyPassword,
  generateToken,
  createSignedSessionToken
};
