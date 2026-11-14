// SK AURA JEWELRY — CUSTOMER STORE CONTROLLER

// State
let storeSettings = {
  storeName: 'SK Aura Jewelry',
  heroTagline: 'Handcrafted Everyday Luxury & Anti-Tarnish Gold Jewellery',
  announcementBar: 'Free shipping all across Pakistan on orders above Rs 1,500',
  announcementEnabled: true,
  announcementTheme: 'gold',
  announcementCustomBg: '#C5A059',
  announcementCustomText: '#1A1A1A',
  shippingFee: 150,
  freeShippingThreshold: 1500,
  codEnabled: true,
  bankDepositEnabled: true,
  bankDetails: null,
  whatsappNumber: '+923001234567',
  instagramLink: 'https://instagram.com/skaura.jewelry',
  aboutText: ''
};

let allProducts = [];
let activeCategory = 'all';
let cart = []; // [{ id, name, colour, price, image, quantity }]
let appliedDiscount = null; // { code, discountAmount }
let activeDetailProduct = null;
let detailQty = 1;

// Format Currency
function formatPkr(num) {
  return 'Rs ' + Math.round(Number(num || 0)).toLocaleString();
}

// Toast Notification
function showToast(message) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast toast-gold';
  toast.innerHTML = `<span>✨</span> <div>${message}</div>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  loadCartFromStorage();
  loadSettings();
  loadProducts();
  setupEventListeners();
});

// -------------------------------------------------------------
// SETTINGS & STOREFRONT INITIALIZATION
// -------------------------------------------------------------
async function loadSettings() {
  try {
    const res = await fetch('/api/settings');
    if (!res.ok) return;
    const data = await res.json();
    storeSettings = { ...storeSettings, ...data };

    // Apply live settings to storefront
    const banner = document.getElementById('announcementBar');
    const annEl = document.getElementById('announcementText');
    const isBannerVisible = storeSettings.announcementEnabled !== false && Boolean(storeSettings.announcementBar && storeSettings.announcementBar.trim());

    if (banner) {
      if (!isBannerVisible) {
        banner.style.display = 'none';
      } else {
        banner.style.display = 'flex';
        if (annEl) {
          annEl.textContent = storeSettings.announcementBar;
        }

        // Apply theme or custom colors
        banner.classList.remove('theme-gold', 'theme-cream', 'theme-rosegold', 'theme-emerald', 'theme-black');
        const theme = storeSettings.announcementTheme || 'gold';

        if (theme === 'custom') {
          banner.style.background = storeSettings.announcementCustomBg || '#C5A059';
          banner.style.color = storeSettings.announcementCustomText || '#1A1A1A';
          banner.style.borderBottom = 'none';
          banner.style.boxShadow = '0 1px 4px rgba(0,0,0,0.12)';
        } else {
          banner.style.background = '';
          banner.style.color = '';
          banner.style.borderBottom = '';
          banner.style.boxShadow = '';
          banner.classList.add(`theme-${theme}`);
        }
      }
    }

    const heroEl = document.getElementById('heroTagline');
    if (heroEl && storeSettings.heroTagline) {
      heroEl.innerHTML = storeSettings.heroTagline.includes('<') 
        ? storeSettings.heroTagline 
        : `${storeSettings.heroTagline.replace(/(&|\.)/g, '$1<br>')} <br><span class="serif-italic">Handcrafted for Daily Wear</span>`;
    }

    const trustEl = document.getElementById('trustFreeShipping');
    if (trustEl) trustEl.textContent = `Orders above ${formatPkr(storeSettings.freeShippingThreshold)}`;

    if (storeSettings.aboutText) {
      document.getElementById('aboutStoryText').textContent = storeSettings.aboutText;
    }

    if (storeSettings.whatsappNumber) {
      let clean = storeSettings.whatsappNumber.replace(/[^0-9]/g, '');
      document.getElementById('footerWhatsApp').href = `https://wa.me/${clean}`;
    }

    if (storeSettings.instagramLink) {
      document.getElementById('footerInstagram').href = storeSettings.instagramLink;
    }

    // Payment methods in checkout
    document.getElementById('codCard').style.display = storeSettings.codEnabled ? 'flex' : 'none';
    document.getElementById('bankCard').style.display = storeSettings.bankDepositEnabled ? 'flex' : 'none';

    if (storeSettings.bankDetails) {
      document.getElementById('bankDisplayBankName').textContent = storeSettings.bankDetails.bankName || 'Meezan Bank Ltd';
      document.getElementById('bankDisplayTitle').textContent = storeSettings.bankDetails.accountTitle || 'SK Aura Jewelry';
      document.getElementById('bankDisplayNumber').textContent = storeSettings.bankDetails.accountNumber || '';
      document.getElementById('bankDisplayIban').textContent = storeSettings.bankDetails.iban || '';
    }

    updateCartUI();
  } catch (err) {
    console.error('Settings fetch error:', err);
  }
}

// -------------------------------------------------------------
// PRODUCTS CATALOG & 4:5 GALLERY
// -------------------------------------------------------------
async function loadProducts() {
  try {
    const res = await fetch('/api/products');
    if (!res.ok) return;
    const data = await res.json();
    allProducts = data.products || [];
    renderProducts();
  } catch (err) {
    console.error('Products fetch error:', err);
  }
}

function renderProducts() {
  const grid = document.getElementById('productsGrid');
  let filtered = allProducts;
  if (activeCategory !== 'all') {
    filtered = filtered.filter(p => p.category.toLowerCase() === activeCategory.toLowerCase());
  }

  if (filtered.length === 0) {
    grid.innerHTML = '<div style="grid-column: 1/-1; text-align:center; padding: 40px; color: #736E67;">No pieces currently available in this category.</div>';
    return;
  }

  grid.innerHTML = filtered.map(p => {
    const isOnSale = p.old_price && p.old_price > p.selling_price;
    const isSoldOut = p.is_sold_out || p.stock <= 0;

    return `
      <div class="product-card" onclick="openProductDetail('${p.id}')">
        <!-- 4:5 Portrait Frame with hover crossfade to on-wrist -->
        <div class="product-image-box">
          <div class="product-badges">
            ${isSoldOut ? '<span class="badge-tag badge-soldout">Sold Out</span>' : ''}
            ${isOnSale && !isSoldOut ? '<span class="badge-tag badge-sale">Sale</span>' : ''}
          </div>

          <img src="${p.image_1 || '/uploads/products/bracelet-flatlay.jpg'}" class="product-card-img primary-img" alt="${p.name}">
          <img src="${p.image_2 || p.image_1 || '/uploads/products/bracelet-wrist.jpg'}" class="product-card-img secondary-img" alt="${p.name} on model">
          <span class="badge-view-hint">Hover / Tap for worn view</span>
        </div>

        <div class="product-card-body">
          <span class="product-category-text">${p.category} · ${p.colour || '18K Gold'}</span>
          <h3 class="product-title">${p.name}</h3>

          <div class="product-price-row">
            <span class="price-current">${formatPkr(p.selling_price)}</span>
            ${isOnSale ? `<span class="price-old">${formatPkr(p.old_price)}</span>` : ''}
          </div>

          <button class="card-add-btn" ${isSoldOut ? 'disabled style="opacity:0.6;cursor:not-allowed;"' : ''} onclick="event.stopPropagation(); quickAddToCart('${p.id}')">
            ${isSoldOut ? 'Sold Out' : '+ Add to Bag'}
          </button>
        </div>
      </div>
    `;
  }).join('');
}

// Category filter tabs
document.querySelectorAll('.category-tabs .tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.category-tabs .tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeCategory = btn.dataset.category;
    renderProducts();
  });
});

// -------------------------------------------------------------
// PRODUCT DETAIL MODAL & SWIPE GALLERY
// -------------------------------------------------------------
window.openProductDetail = function(productId) {
  const prod = allProducts.find(p => p.id === productId);
  if (!prod) return;

  activeDetailProduct = prod;
  detailQty = 1;
  document.getElementById('qtyVal').textContent = detailQty;

  document.getElementById('detailCategory').textContent = `${prod.category} · Atelier Collection`;
  document.getElementById('detailName').textContent = prod.name;
  document.getElementById('detailDesc').textContent = prod.description || 'Waterproof, hypoallergenic, 18K real gold plated jewelry crafted for effortless everyday style.';
  document.getElementById('detailColour').textContent = prod.colour || '18K Gold';

  document.getElementById('detailPrice').textContent = formatPkr(prod.selling_price);
  const oldPriceEl = document.getElementById('detailOldPrice');
  if (prod.old_price && prod.old_price > prod.selling_price) {
    oldPriceEl.textContent = formatPkr(prod.old_price);
    oldPriceEl.style.display = 'inline-block';
  } else {
    oldPriceEl.style.display = 'none';
  }

  const stockBadge = document.getElementById('detailStockBadge');
  if (prod.is_sold_out || prod.stock <= 0) {
    stockBadge.textContent = 'Sold Out';
    stockBadge.style.background = '#FEE2E2';
    stockBadge.style.color = '#B91C1C';
    document.getElementById('detailAddToCartBtn').disabled = true;
    document.getElementById('detailAddToCartBtn').textContent = 'Currently Sold Out';
  } else {
    stockBadge.textContent = prod.stock <= 3 ? `Low Stock: Only ${prod.stock} left` : 'In Stock & Ready to Ship';
    stockBadge.style.background = '#DCFCE7';
    stockBadge.style.color = '#15803D';
    document.getElementById('detailAddToCartBtn').disabled = false;
    document.getElementById('detailAddToCartBtn').textContent = 'Add to Bag';
  }

  // Gallery images
  const img1 = prod.image_1 || '/uploads/products/bracelet-flatlay.jpg';
  const img2 = prod.image_2 || img1;

  document.getElementById('detailImg').src = img1;
  document.getElementById('galleryTag').textContent = 'Flat-Lay Shot';

  document.getElementById('thumbImg1').src = img1;
  document.getElementById('thumbImg2').src = img2;

  document.getElementById('thumbBtn1').classList.add('active');
  document.getElementById('thumbBtn2').classList.remove('active');

  document.getElementById('thumbBtn1').onclick = () => {
    document.getElementById('detailImg').src = img1;
    document.getElementById('galleryTag').textContent = 'Flat-Lay Shot';
    document.getElementById('thumbBtn1').classList.add('active');
    document.getElementById('thumbBtn2').classList.remove('active');
  };

  document.getElementById('thumbBtn2').onclick = () => {
    document.getElementById('detailImg').src = img2;
    document.getElementById('galleryTag').textContent = 'On-Wrist / Model View';
    document.getElementById('thumbBtn2').classList.add('active');
    document.getElementById('thumbBtn1').classList.remove('active');
  };

  document.getElementById('productDetailModal').style.display = 'flex';
};

window.closeProductModal = function() {
  document.getElementById('productDetailModal').style.display = 'none';
};

// Quantity picker inside detail modal
document.getElementById('qtyMinusBtn').addEventListener('click', () => {
  if (detailQty > 1) {
    detailQty--;
    document.getElementById('qtyVal').textContent = detailQty;
  }
});

document.getElementById('qtyPlusBtn').addEventListener('click', () => {
  if (activeDetailProduct && detailQty < activeDetailProduct.stock) {
    detailQty++;
    document.getElementById('qtyVal').textContent = detailQty;
  } else {
    showToast(`Maximum available stock is ${activeDetailProduct.stock}`);
  }
});

document.getElementById('detailAddToCartBtn').addEventListener('click', () => {
  if (!activeDetailProduct) return;
  addToCart(activeDetailProduct, detailQty);
  closeProductModal();
  openCartDrawer();
});

// Quick Add from Grid
window.quickAddToCart = function(productId) {
  const prod = allProducts.find(p => p.id === productId);
  if (!prod || prod.is_sold_out || prod.stock <= 0) return;
  addToCart(prod, 1);
  openCartDrawer();
};

// -------------------------------------------------------------
// SHOPPING CART LOGIC
// -------------------------------------------------------------
function addToCart(product, quantity = 1) {
  const existing = cart.find(item => item.id === product.id);
  if (existing) {
    existing.quantity += quantity;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      colour: product.colour || '18K Gold',
      price: product.selling_price,
      image: product.image_1,
      quantity
    });
  }
  saveCartToStorage();
  updateCartUI();
  showToast(`Added ${product.name} to your shopping bag!`);
}

function updateCartQuantity(productId, delta) {
  const item = cart.find(i => i.id === productId);
  if (!item) return;
  item.quantity += delta;
  if (item.quantity <= 0) {
    cart = cart.filter(i => i.id !== productId);
  }
  saveCartToStorage();
  updateCartUI();
}

function removeCartItem(productId) {
  cart = cart.filter(i => i.id !== productId);
  saveCartToStorage();
  updateCartUI();
}

function saveCartToStorage() {
  localStorage.setItem('skaura_cart', JSON.stringify(cart));
}

function loadCartFromStorage() {
  try {
    const raw = localStorage.getItem('skaura_cart');
    if (raw) cart = JSON.parse(raw);
  } catch (e) {
    cart = [];
  }
}

function updateCartUI() {
  const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  document.getElementById('cartCountBadge').textContent = totalCount;
  document.getElementById('cartHeaderCount').textContent = `(${totalCount} item${totalCount === 1 ? '' : 's'})`;

  // Render items in drawer
  const container = document.getElementById('cartItemsContainer');
  if (cart.length === 0) {
    container.innerHTML = `
      <div style="text-align:center; padding: 40px 10px; color: #736E67;">
        <span style="font-size:32px;display:block;margin-bottom:10px;">🛍️</span>
        <p>Your shopping bag is empty.</p>
        <button class="btn btn-gold btn-sm mt-3" onclick="closeCartDrawer()">Explore Catalog</button>
      </div>
    `;
    document.getElementById('cartSubtotal').textContent = 'Rs 0';
    document.getElementById('cartShipping').textContent = 'Rs 0';
    document.getElementById('cartTotal').textContent = 'Rs 0';
    document.getElementById('freeShippingStatus').textContent = `Add ${formatPkr(storeSettings.freeShippingThreshold)} more for FREE delivery!`;
    document.getElementById('shippingProgressFill').style.width = '0%';
    document.getElementById('checkoutBtn').disabled = true;
    return;
  }

  document.getElementById('checkoutBtn').disabled = false;

  container.innerHTML = cart.map(item => `
    <div class="cart-item">
      <img src="${item.image || '/uploads/products/bracelet-flatlay.jpg'}" class="cart-item-img" alt="${item.name}">
      <div class="cart-item-details">
        <h4 class="cart-item-name">${item.name}</h4>
        <span class="cart-item-colour">${item.colour}</span>
        <span class="cart-item-price">${formatPkr(item.price)}</span>

        <div class="cart-item-bottom">
          <div class="qty-controls">
            <button class="qty-btn" onclick="updateCartQuantity('${item.id}', -1)">-</button>
            <span class="qty-num">${item.quantity}</span>
            <button class="qty-btn" onclick="updateCartQuantity('${item.id}', 1)">+</button>
          </div>
          <button class="cart-remove-btn" onclick="removeCartItem('${item.id}')">Remove</button>
        </div>
      </div>
    </div>
  `).join('');

  // Calculations
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  let discountVal = 0;
  if (appliedDiscount) {
    discountVal = appliedDiscount.discountAmount;
  }

  const threshold = storeSettings.freeShippingThreshold || 1500;
  const isFree = (subtotal - discountVal) >= threshold;
  const shippingFee = isFree ? 0 : (storeSettings.shippingFee || 150);
  const total = Math.max(0, subtotal - discountVal + shippingFee);

  // Free shipping meter
  const progressPercent = Math.min(100, Math.round(((subtotal - discountVal) / threshold) * 100));
  document.getElementById('shippingProgressFill').style.width = `${progressPercent}%`;

  if (isFree) {
    document.getElementById('freeShippingStatus').textContent = '🎉 You have unlocked FREE Nationwide Delivery!';
  } else {
    const diff = threshold - (subtotal - discountVal);
    document.getElementById('freeShippingStatus').textContent = `Add ${formatPkr(diff)} more to unlock FREE Delivery!`;
  }

  document.getElementById('cartSubtotal').textContent = formatPkr(subtotal);
  if (discountVal > 0) {
    document.getElementById('cartDiscountRow').style.display = 'flex';
    document.getElementById('cartDiscount').textContent = `-${formatPkr(discountVal)}`;
  } else {
    document.getElementById('cartDiscountRow').style.display = 'none';
  }
  document.getElementById('cartShipping').textContent = shippingFee === 0 ? 'FREE' : formatPkr(shippingFee);
  document.getElementById('cartTotal').textContent = formatPkr(total);
}

// -------------------------------------------------------------
// CART DRAWER OPEN / CLOSE
// -------------------------------------------------------------
function openCartDrawer() {
  document.getElementById('cartDrawerOverlay').style.display = 'flex';
}

function closeCartDrawer() {
  document.getElementById('cartDrawerOverlay').style.display = 'none';
}

document.getElementById('cartToggleBtn').addEventListener('click', openCartDrawer);
document.getElementById('closeCartBtn').addEventListener('click', closeCartDrawer);

// Coupon code check
document.getElementById('applyCouponBtn').addEventListener('click', async () => {
  const code = document.getElementById('couponCodeInput').value.trim();
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const msgBox = document.getElementById('couponMessage');

  if (!code) return;

  try {
    const res = await fetch('/api/discounts/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, subtotal })
    });
    const data = await res.json();

    if (!res.ok) {
      msgBox.textContent = data.message || 'Invalid code';
      msgBox.style.color = '#B91C1C';
      msgBox.style.display = 'block';
      appliedDiscount = null;
      updateCartUI();
      return;
    }

    appliedDiscount = {
      code: data.code,
      discountAmount: data.discountAmount
    };

    msgBox.textContent = data.message;
    msgBox.style.color = '#15803D';
    msgBox.style.display = 'block';
    updateCartUI();
  } catch (err) {
    console.error('Coupon check error:', err);
  }
});

// -------------------------------------------------------------
// CHECKOUT MODAL & ORDER CREATION
// -------------------------------------------------------------
document.getElementById('checkoutBtn').addEventListener('click', () => {
  if (cart.length === 0) return;
  closeCartDrawer();

  // Populate checkout summary
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discountVal = appliedDiscount ? appliedDiscount.discountAmount : 0;
  const threshold = storeSettings.freeShippingThreshold || 1500;
  const shippingFee = (subtotal - discountVal) >= threshold ? 0 : (storeSettings.shippingFee || 150);
  const total = Math.max(0, subtotal - discountVal + shippingFee);

  document.getElementById('checkoutSubtotal').textContent = formatPkr(subtotal);
  if (discountVal > 0) {
    document.getElementById('checkoutDiscountRow').style.display = 'flex';
    document.getElementById('checkoutDiscount').textContent = `-${formatPkr(discountVal)}`;
  } else {
    document.getElementById('checkoutDiscountRow').style.display = 'none';
  }
  document.getElementById('checkoutShipping').textContent = shippingFee === 0 ? 'FREE' : formatPkr(shippingFee);
  document.getElementById('checkoutTotal').textContent = formatPkr(total);

  // Toggle bank details based on radio
  const updatePaymentSelection = () => {
    const isBank = document.getElementById('radioBank').checked;
    document.getElementById('checkoutBankDetails').style.display = isBank ? 'block' : 'none';
  };
  document.getElementById('radioCod').onchange = updatePaymentSelection;
  document.getElementById('radioBank').onchange = updatePaymentSelection;
  updatePaymentSelection();

  document.getElementById('checkoutModal').style.display = 'flex';
});

window.closeCheckoutModal = function() {
  document.getElementById('checkoutModal').style.display = 'none';
};

// Checkout Form Submission
document.getElementById('checkoutForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById('placeOrderSubmitBtn');
  const errBox = document.getElementById('checkoutError');
  errBox.style.display = 'none';

  const customer = {
    name: document.getElementById('custName').value.trim(),
    phone: document.getElementById('custPhone').value.trim(),
    city: document.getElementById('custCity').value.trim(),
    address: document.getElementById('custAddress').value.trim(),
    notes: document.getElementById('custNotes').value.trim()
  };

  const paymentMethod = document.getElementById('radioBank').checked ? 'bank_deposit' : 'cod';
  const discountCode = appliedDiscount ? appliedDiscount.code : null;

  const items = cart.map(i => ({
    productId: i.id,
    quantity: i.quantity
  }));

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span>Processing Order...</span>';

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer,
        items,
        paymentMethod,
        discountCode
      })
    });

    const data = await res.json();

    if (!res.ok) {
      errBox.textContent = data.error || 'Failed to place order';
      errBox.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>Confirm & Place Order</span>';
      return;
    }

    // Order Success!
    closeCheckoutModal();
    cart = [];
    appliedDiscount = null;
    saveCartToStorage();
    updateCartUI();

    document.getElementById('confirmOrderId').textContent = data.order.id;
    document.getElementById('confirmationModal').style.display = 'flex';

    document.getElementById('btnTrackConfirmedOrder').onclick = () => {
      closeConfirmationModal();
      openTrackModal(data.order.id);
    };

    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span>Confirm & Place Order</span>';
    loadProducts(); // refresh stock counts
  } catch (err) {
    console.error('Order creation error:', err);
    errBox.textContent = 'Network error while placing order. Please try again.';
    errBox.style.display = 'block';
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span>Confirm & Place Order</span>';
  }
});

window.closeConfirmationModal = function() {
  document.getElementById('confirmationModal').style.display = 'none';
};

// -------------------------------------------------------------
// LIVE TRACK ORDER MODAL (Immediate updates from Owner Dashboard)
// -------------------------------------------------------------
window.openTrackModal = function(prefillId = '') {
  document.getElementById('trackModal').style.display = 'flex';
  if (prefillId) {
    document.getElementById('trackOrderInput').value = prefillId;
    searchTracking(prefillId);
  }
};

window.closeTrackModal = function() {
  document.getElementById('trackModal').style.display = 'none';
};

document.getElementById('navTrackBtn').addEventListener('click', (e) => {
  e.preventDefault();
  openTrackModal();
});

document.getElementById('btnSearchTracking').addEventListener('click', () => {
  const id = document.getElementById('trackOrderInput').value.trim();
  if (id) searchTracking(id);
});

async function searchTracking(orderId) {
  const errBox = document.getElementById('trackError');
  const resBox = document.getElementById('trackResultBox');
  errBox.style.display = 'none';
  resBox.style.display = 'none';

  try {
    const res = await fetch(`/api/track/${encodeURIComponent(orderId)}`);
    const data = await res.json();

    if (!res.ok) {
      errBox.textContent = data.error || 'Order not found. Please verify your order number.';
      errBox.style.display = 'block';
      return;
    }

    // Populate tracking results
    document.getElementById('trackDisplayId').textContent = data.id;
    const statusBadge = document.getElementById('trackDisplayStatus');
    statusBadge.textContent = data.orderStatus.toUpperCase();
    statusBadge.className = `badge badge-${data.orderStatus}`;

    // Courier details
    const courierBox = document.getElementById('trackCourierBox');
    if (data.courier && data.trackingNumber) {
      document.getElementById('trackCourierName').textContent = data.courier;
      document.getElementById('trackCourierCode').textContent = data.trackingNumber;
      courierBox.style.display = 'flex';
    } else {
      courierBox.style.display = 'none';
    }

    // Update Milestone Stepper
    updateMilestoneStepper(data.orderStatus);

    // Render Timeline history
    const historyList = document.getElementById('trackHistoryList');
    historyList.innerHTML = (data.history || []).map(h => `
      <div class="track-history-item">
        <strong>${h.status.toUpperCase()}</strong>: ${h.note || ''}
        <div class="history-time">${new Date(h.timestamp).toLocaleString()}</div>
      </div>
    `).join('');

    // Package contents
    const itemsList = document.getElementById('trackItemsList');
    itemsList.innerHTML = (data.items || []).map(i => `
      <div class="track-item-pill">
        <img src="${i.image || '/uploads/products/bracelet-flatlay.jpg'}" class="track-item-thumb">
        <div>
          <strong>${i.name}</strong> (${i.colour || 'Gold'}) x ${i.quantity}
          <div class="text-gold font-weight-bold">${formatPkr(i.price)}</div>
        </div>
      </div>
    `).join('');

    resBox.style.display = 'block';
  } catch (err) {
    console.error('Tracking fetch error:', err);
    errBox.textContent = 'Failed to fetch tracking data.';
    errBox.style.display = 'block';
  }
}

function updateMilestoneStepper(status) {
  const steps = ['placed', 'confirmed', 'shipped', 'delivered'];
  const currentIndex = steps.indexOf(status);

  const stepPlaced = document.getElementById('stepPlaced');
  const stepConfirmed = document.getElementById('stepConfirmed');
  const stepShipped = document.getElementById('stepShipped');
  const stepDelivered = document.getElementById('stepDelivered');
  const line1 = document.getElementById('line1');
  const line2 = document.getElementById('line2');
  const line3 = document.getElementById('line3');

  [stepPlaced, stepConfirmed, stepShipped, stepDelivered].forEach(node => {
    node.className = 'step-node';
  });
  [line1, line2, line3].forEach(line => line.className = 'step-line');

  if (currentIndex >= 0) {
    stepPlaced.classList.add(currentIndex === 0 ? 'active' : 'completed');
  }
  if (currentIndex >= 1) {
    line1.classList.add('active');
    stepConfirmed.classList.add(currentIndex === 1 ? 'active' : 'completed');
  }
  if (currentIndex >= 2) {
    line2.classList.add('active');
    stepShipped.classList.add(currentIndex === 2 ? 'active' : 'completed');
  }
  if (currentIndex >= 3) {
    line3.classList.add('active');
    stepDelivered.classList.add('completed');
  }
}

// -------------------------------------------------------------
// MOBILE DRAWER & GENERAL EVENT LISTENERS
// -------------------------------------------------------------
function setupEventListeners() {
  document.getElementById('menuToggleBtn').addEventListener('click', () => {
    document.getElementById('mobileDrawer').style.display = 'flex';
  });

  document.getElementById('closeDrawerBtn').addEventListener('click', closeMobileDrawer);

  // Click outside to dismiss modals
  window.addEventListener('click', (e) => {
    if (e.target.classList.contains('cart-drawer-overlay')) closeCartDrawer();
    if (e.target.classList.contains('modal-overlay')) {
      e.target.style.display = 'none';
    }
  });

  document.getElementById('searchToggleBtn').addEventListener('click', () => {
    const term = prompt('Search jewelry collection (e.g. Ring, Bracelet, Gold):');
    if (term) {
      const q = term.toLowerCase();
      const match = allProducts.find(p => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
      if (match) {
        openProductDetail(match.id);
      } else {
        alert('No exact match found. Please browse our collections below.');
      }
    }
  });
}

window.closeMobileDrawer = function() {
  document.getElementById('mobileDrawer').style.display = 'none';
};
