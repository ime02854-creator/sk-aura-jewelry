// SK AURA JEWELRY — OWNER DASHBOARD CONTROLLER

// State
let currentOwner = null;
let currentTab = 'dashboard';
let currentPeriod = '30days';
let customStart = null;
let customEnd = null;
let orderSearch = '';
let orderStatusFilter = 'all';
let customerSearch = '';
let inventoryFilter = 'all';
let cachedOrders = [];
let cachedProducts = [];
let currentOpenOrderId = null;
let knownOrderIds = new Set();
let pollInterval = null;

// Sound synthesizer using Web Audio API for reliable bell chime
function playOrderChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    // Luxury two-tone chime
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5

    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 1.2);
  } catch (e) {
    console.log('Audio chime not supported or muted');
  }
}

// Toast Notification
function showToast(message, type = 'gold') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>✨</span> <div>${message}</div>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// Format Currency
function formatPkr(num) {
  return 'Rs ' + Math.round(Number(num || 0)).toLocaleString();
}

// Initialize on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  checkAuth();
  setupNavigation();
  setupAuthForms();
  setupDashboardControls();
  setupOrdersSection();
  setupProductsSection();
  setupOffersSection();
  setupCustomersSection();
  setupInventorySection();
  setupSettingsSection();
  setupModalDismiss();

  // Check URL params for password reset token
  const urlParams = new URLSearchParams(window.location.search);
  const resetToken = urlParams.get('token');
  if (resetToken) {
    showResetPasswordForm(resetToken);
  }
});

// Auth token helper for environments where cookies are restricted (e.g., WebViews/iframes)
const TOKEN_STORAGE_KEY = 'skaura_admin_token';
function getStoredToken() {
  try { return localStorage.getItem(TOKEN_STORAGE_KEY) || ''; } catch (_) { return ''; }
}
function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch (_) {}
}

// Automatically attach Bearer token to /api/admin/* requests
const originalFetch = window.fetch.bind(window);
window.fetch = function(input, init = {}) {
  const url = typeof input === 'string' ? input : (input && input.url) || '';
  if (url.startsWith('/api/admin')) {
    const token = getStoredToken();
    if (token) {
      const headers = new Headers(init.headers || {});
      if (!headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      init = { ...init, headers };
    }
  }
  return originalFetch(input, init);
};

// -------------------------------------------------------------
// AUTHENTICATION & SESSION
// -------------------------------------------------------------
async function checkAuth() {
  try {
    const res = await fetch('/api/admin/auth/me');
    if (res.ok) {
      const data = await res.json();
      if (data.authenticated) {
        currentOwner = data;
        document.getElementById('sidebarOwnerEmail').textContent = data.email;
        showDashboardApp();
        loadAllData();
        startOrderPolling();
        return;
      }
    } else if (res.status === 401) {
      setStoredToken('');
    }
  } catch (e) {
    console.error('Auth check error:', e);
  }
  showAuthView();
}

function showAuthView() {
  document.getElementById('authView').style.display = 'flex';
  document.getElementById('dashboardApp').style.display = 'none';
  if (pollInterval) clearInterval(pollInterval);
}

function showDashboardApp() {
  document.getElementById('authView').style.display = 'none';
  document.getElementById('dashboardApp').style.display = 'flex';
}

function showResetPasswordForm(token) {
  showAuthView();
  document.getElementById('loginForm').style.display = 'none';
  document.getElementById('twoFactorForm').style.display = 'none';
  const resetForm = document.getElementById('resetPasswordForm');
  resetForm.style.display = 'flex';
  resetForm.dataset.token = token;
}

function setupAuthForms() {
  const loginForm = document.getElementById('loginForm');
  const twoFactorForm = document.getElementById('twoFactorForm');
  const resetForm = document.getElementById('resetPasswordForm');
  const loginError = document.getElementById('loginError');

  // Login Submit
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.style.display = 'none';
    const email = (document.getElementById('loginEmail').value || '').trim();
    const password = (document.getElementById('loginPassword').value || '').trim();
    const rememberMe = document.getElementById('rememberMe').checked;

    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, rememberMe })
      });
      const data = await res.json();

      if (!res.ok) {
        loginError.textContent = data.error || 'Login failed';
        loginError.style.display = 'block';
        return;
      }

      if (data.requires2FA) {
        loginForm.style.display = 'none';
        twoFactorForm.style.display = 'flex';
        twoFactorForm.dataset.tempToken = data.tempToken;
        if (data.devCode) {
          showToast(`2FA Dev Code: ${data.devCode}`, 'gold');
          document.getElementById('twoFactorCode').value = data.devCode;
        }
        return;
      }

      if (data.token) {
        setStoredToken(data.token);
      }
      currentOwner = data.owner;
      document.getElementById('sidebarOwnerEmail').textContent = currentOwner.email;
      showToast('Welcome back, Owner!', 'gold');
      showDashboardApp();
      loadAllData();
      startOrderPolling();
    } catch (err) {
      loginError.textContent = 'Server connection error. Please try again.';
      loginError.style.display = 'block';
    }
  });

  // 2FA Submit
  twoFactorForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('twoFactorCode').value;
    const errBox = document.getElementById('twoFactorError');
    errBox.style.display = 'none';

    try {
      const res = await fetch('/api/admin/auth/verify-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code })
      });
      const data = await res.json();

      if (!res.ok) {
        errBox.textContent = data.error || 'Incorrect code';
        errBox.style.display = 'block';
        return;
      }

      if (data.token) {
        setStoredToken(data.token);
      }
      showToast('2FA Verified Successfully', 'gold');
      showDashboardApp();
      loadAllData();
      startOrderPolling();
    } catch (err) {
      errBox.textContent = 'Verification error. Try again.';
      errBox.style.display = 'block';
    }
  });

  document.getElementById('backToLoginBtn').addEventListener('click', () => {
    twoFactorForm.style.display = 'none';
    loginForm.style.display = 'flex';
  });

  // Forgot Password Flow
  document.getElementById('forgotPasswordBtn').addEventListener('click', async () => {
    const email = document.getElementById('loginEmail').value;
    if (!email) {
      alert('Please enter your owner email address.');
      return;
    }
    const res = await fetch('/api/admin/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (data.resetToken) {
      if (confirm(`Reset link generated: ${data.resetLink}\n\nWould you like to open the reset password screen now?`)) {
        showResetPasswordForm(data.resetToken);
      }
    } else {
      alert(data.message);
    }
  });

  // Reset Password Submit
  resetForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = resetForm.dataset.token;
    const newPassword = document.getElementById('newPassword').value;
    const resetError = document.getElementById('resetError');
    const resetSuccess = document.getElementById('resetSuccess');
    resetError.style.display = 'none';
    resetSuccess.style.display = 'none';

    try {
      const res = await fetch('/api/admin/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword })
      });
      const data = await res.json();

      if (!res.ok) {
        resetError.textContent = data.error || 'Failed to reset password';
        resetError.style.display = 'block';
        return;
      }

      resetSuccess.textContent = data.message;
      resetSuccess.style.display = 'block';
      setTimeout(() => {
        window.location.href = '/admin';
      }, 1500);
    } catch (err) {
      resetError.textContent = 'Network error during reset.';
      resetError.style.display = 'block';
    }
  });

  document.getElementById('cancelResetBtn').addEventListener('click', () => {
    window.location.href = '/admin';
  });

  // Logout Buttons
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    if (confirm('Log out of Owner Dashboard?')) {
      await fetch('/api/admin/auth/logout', { method: 'POST' });
      setStoredToken('');
      showAuthView();
    }
  });

  document.getElementById('logoutAllBtn').addEventListener('click', async () => {
    if (confirm('Log out of all devices and active sessions?')) {
      await fetch('/api/admin/auth/logout-all', { method: 'POST' });
      setStoredToken('');
      alert('All devices logged out. Please log in again.');
      showAuthView();
    }
  });
}

// -------------------------------------------------------------
// NAVIGATION & TABS
// -------------------------------------------------------------
function setupNavigation() {
  const switchTab = (tabId) => {
    currentTab = tabId;

    // Sidebar items
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.tab === tabId);
    });

    // Mobile bottom nav items
    document.querySelectorAll('.mobile-bottom-nav .mobile-nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.tab === tabId);
    });

    // Content tabs
    document.querySelectorAll('.content-tab').forEach(sec => {
      sec.classList.remove('active');
    });
    const targetSection = document.getElementById(`tab-${tabId}`);
    if (targetSection) targetSection.classList.add('active');

    // Trigger tab-specific refresh if needed
    if (tabId === 'dashboard') loadStats();
    if (tabId === 'orders') loadOrders();
    if (tabId === 'products') loadProducts();
    if (tabId === 'offers') loadOffers();
    if (tabId === 'customers') loadCustomers();
    if (tabId === 'inventory') loadInventory();
    if (tabId === 'settings') loadSettings();
  };

  document.querySelectorAll('[data-tab]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      switchTab(btn.dataset.tab);
    });
  });

  document.getElementById('refreshBtn').addEventListener('click', () => {
    loadAllData();
    showToast('Data refreshed', 'gold');
  });

  document.getElementById('orderAlertBell').addEventListener('click', () => {
    switchTab('orders');
  });
}

function loadAllData() {
  loadStats();
  loadOrders();
  loadProducts();
  loadOffers();
  loadCustomers();
  loadInventory();
  loadSettings();
}

// -------------------------------------------------------------
// SECTION 1: DASHBOARD ANALYTICS & CHARTS
// -------------------------------------------------------------
function setupDashboardControls() {
  // Period filter pills
  document.querySelectorAll('.date-filter-group .filter-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      if (pill.id === 'customFilterBtn') {
        const box = document.getElementById('customDateRow');
        box.style.display = box.style.display === 'none' ? 'block' : 'none';
        return;
      }
      document.querySelectorAll('.date-filter-group .filter-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      document.getElementById('customDateRow').style.display = 'none';

      currentPeriod = pill.dataset.period;
      customStart = null;
      customEnd = null;
      loadStats();
    });
  });

  // Custom date range
  document.getElementById('applyCustomDateBtn').addEventListener('click', () => {
    const start = document.getElementById('customStartDate').value;
    const end = document.getElementById('customEndDate').value;
    if (!start) return alert('Select start date');
    currentPeriod = 'custom';
    customStart = start;
    customEnd = end;
    document.querySelectorAll('.date-filter-group .filter-pill').forEach(p => p.classList.remove('active'));
    document.getElementById('customFilterBtn').classList.add('active');
    loadStats();
  });

  // Add Expense button
  document.getElementById('addExpenseBtn').addEventListener('click', () => {
    document.getElementById('expDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('expenseModal').style.display = 'flex';
  });

  // Add Expense Form
  document.getElementById('expenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const date = document.getElementById('expDate').value;
    const category = document.getElementById('expCategory').value;
    const amount = Number(document.getElementById('expAmount').value);
    const note = document.getElementById('expNote').value;

    const res = await fetch('/api/admin/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, category, amount, note })
    });

    if (res.ok) {
      document.getElementById('expenseModal').style.display = 'none';
      document.getElementById('expenseForm').reset();
      showToast('Expense added. Net profit updated!', 'gold');
      loadStats();
    }
  });
}

async function loadStats() {
  try {
    let url = `/api/admin/stats?dateFilter=${currentPeriod}`;
    if (customStart) url += `&start=${customStart}`;
    if (customEnd) url += `&end=${customEnd}`;

    const res = await fetch(url);
    if (!res.ok) return;
    const data = await res.json();
    const stats = data.stats;

    // Metric cards
    document.getElementById('metricTodaySales').textContent = formatPkr(stats.today.sales);
    document.getElementById('metricTodayProfit').textContent = `Profit: ${formatPkr(stats.today.profit)}`;

    document.getElementById('metricWeekSales').textContent = formatPkr(stats.thisWeek.sales);
    document.getElementById('metricWeekProfit').textContent = `Profit: ${formatPkr(stats.thisWeek.profit)}`;

    document.getElementById('metricMonthSales').textContent = formatPkr(stats.thisMonth.sales);
    document.getElementById('metricMonthProfit').textContent = `Profit: ${formatPkr(stats.thisMonth.profit)}`;

    document.getElementById('metricWaitingOrders').textContent = stats.newOrdersWaiting;
    const badge = document.getElementById('waitingOrdersBadge');
    if (stats.newOrdersWaiting > 0) {
      badge.textContent = stats.newOrdersWaiting;
      badge.style.display = 'inline-block';
      document.getElementById('bellBadge').style.display = 'block';
      document.getElementById('mobileOrderDot').style.display = 'block';
    } else {
      badge.style.display = 'none';
      document.getElementById('bellBadge').style.display = 'none';
      document.getElementById('mobileOrderDot').style.display = 'none';
    }

    document.getElementById('metricGrossProfit').textContent = formatPkr(stats.grossProfit);
    document.getElementById('metricNetProfit').textContent = formatPkr(stats.netProfit);
    document.getElementById('metricExpensesSub').textContent = `After ${formatPkr(stats.totalExpenses)} expenses`;

    document.getElementById('metricLowStock').textContent = stats.lowStockCount;
    const lowBadge = document.getElementById('lowStockBadge');
    if (stats.lowStockCount > 0) {
      lowBadge.textContent = stats.lowStockCount;
      lowBadge.style.display = 'inline-block';
    } else {
      lowBadge.style.display = 'none';
    }

    // Cancelled and returned breakdown
    document.getElementById('cancelledOrdersCount').textContent = `${stats.cancelledCount} orders (${formatPkr(stats.cancelledTotal)})`;
    document.getElementById('returnedOrdersCount').textContent = `${stats.returnedCount} orders (${formatPkr(stats.returnedTotal)})`;

    // Render Chart
    renderSalesChart(stats.chartDays);

    // Render Best Sellers
    renderBestSellers(stats.bestSellers);

    // Render Expenses list
    renderExpenses(stats.expenses);
  } catch (err) {
    console.error('Stats loading error:', err);
  }
}

function renderSalesChart(chartDays) {
  const container = document.getElementById('salesChartBox');
  if (!chartDays || chartDays.length === 0) {
    container.innerHTML = '<p class="text-muted text-center w-100">No chart data</p>';
    return;
  }

  const maxVal = Math.max(...chartDays.map(d => Math.max(d.sales, d.profit)), 1000);
  const width = 800;
  const height = 240;
  const paddingBottom = 30;
  const paddingTop = 20;
  const effectiveHeight = height - paddingBottom - paddingTop;
  const stepX = width / (chartDays.length - 1);

  // Generate path points for sales and profit
  const salesPoints = chartDays.map((d, i) => {
    const x = i * stepX;
    const y = height - paddingBottom - (d.sales / maxVal) * effectiveHeight;
    return `${x},${y}`;
  });

  const profitPoints = chartDays.map((d, i) => {
    const x = i * stepX;
    const y = height - paddingBottom - (Math.max(0, d.profit) / maxVal) * effectiveHeight;
    return `${x},${y}`;
  });

  const salesPath = `M ${salesPoints.join(' L ')}`;
  const profitPath = `M ${profitPoints.join(' L ')}`;

  // Area fill path for sales
  const salesArea = `M ${salesPoints[0]} L ${salesPoints.join(' L ')} L ${width},${height - paddingBottom} L 0,${height - paddingBottom} Z`;

  let svgHtml = `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
      <defs>
        <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#B8860B" stop-opacity="0.25"/>
          <stop offset="100%" stop-color="#B8860B" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      <!-- Grid lines -->
      <line x1="0" y1="${height - paddingBottom}" x2="${width}" y2="${height - paddingBottom}" stroke="#E7E2D6" stroke-width="1"/>
      <line x1="0" y1="${height - paddingBottom - effectiveHeight / 2}" x2="${width}" y2="${height - paddingBottom - effectiveHeight / 2}" stroke="#F0ECE1" stroke-width="1" stroke-dasharray="4"/>
      <line x1="0" y1="${paddingTop}" x2="${width}" y2="${paddingTop}" stroke="#F0ECE1" stroke-width="1" stroke-dasharray="4"/>

      <!-- Paths -->
      <path d="${salesArea}" fill="url(#salesGrad)" />
      <path d="${salesPath}" fill="none" stroke="#B8860B" stroke-width="2.5" />
      <path d="${profitPath}" fill="none" stroke="#15803D" stroke-width="2.5" />

      <!-- Data Dots & Hover Labels (every 5 days) -->
      ${chartDays.map((d, i) => {
        if (i % 5 !== 0 && i !== chartDays.length - 1) return '';
        const x = i * stepX;
        const ySales = height - paddingBottom - (d.sales / maxVal) * effectiveHeight;
        return `
          <circle cx="${x}" cy="${ySales}" r="3.5" fill="#B8860B" />
          <text x="${x}" y="${height - 8}" font-size="10" font-family="Outfit" fill="#78716C" text-anchor="middle">${d.label}</text>
        `;
      }).join('')}
    </svg>
  `;

  container.innerHTML = svgHtml;
}

function renderBestSellers(list) {
  const container = document.getElementById('bestSellersList');
  if (!list || list.length === 0) {
    container.innerHTML = '<p class="text-muted p-3">No sales registered yet.</p>';
    return;
  }

  container.innerHTML = list.map(item => `
    <div class="best-seller-item">
      <img src="${item.image || '/uploads/products/bracelet-flatlay.jpg'}" class="best-seller-thumb" alt="${item.name}">
      <div class="best-seller-info">
        <div class="best-seller-name">${item.name}</div>
        <div class="best-seller-stats">${item.quantity} units sold · <span class="text-gold font-weight-bold">${formatPkr(item.revenue)}</span></div>
      </div>
    </div>
  `).join('');
}

function renderExpenses(expenses) {
  const tbody = document.getElementById('expensesTableBody');
  if (!expenses || expenses.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-muted text-center">No manual expenses logged for this period.</td></tr>';
    return;
  }

  tbody.innerHTML = expenses.map(e => `
    <tr>
      <td>${e.date}</td>
      <td><strong>${e.category}</strong></td>
      <td class="text-muted">${e.note || '-'}</td>
      <td class="text-danger font-weight-bold">${formatPkr(e.amount)}</td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick="deleteExpense('${e.id}')">Delete</button>
      </td>
    </tr>
  `).join('');
}

window.deleteExpense = async function(id) {
  if (confirm('Delete this expense?')) {
    await fetch(`/api/admin/expenses/${id}`, { method: 'DELETE' });
    showToast('Expense removed', 'gold');
    loadStats();
  }
};

// -------------------------------------------------------------
// SECTION 2: ORDERS MANAGEMENT
// -------------------------------------------------------------
function setupOrdersSection() {
  // Search
  document.getElementById('orderSearchInput').addEventListener('input', (e) => {
    orderSearch = e.target.value;
    renderOrders();
  });

  // Filter chips
  document.querySelectorAll('.status-chips .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.status-chips .chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      orderStatusFilter = chip.dataset.status;
      renderOrders();
    });
  });

  // Export CSV
  document.getElementById('exportOrdersCsvBtn').addEventListener('click', () => {
    window.location.href = '/api/admin/orders/export';
  });

  // Save Order Fulfillment Modal
  document.getElementById('btnSaveOrderFulfillment').addEventListener('click', async () => {
    if (!currentOpenOrderId) return;
    const status = document.getElementById('modalOrderStatusSelect').value;
    const courier = document.getElementById('modalCourierSelect').value;
    const trackingNumber = document.getElementById('modalTrackingNumber').value;
    const paymentStatus = document.getElementById('modalPaymentStatusSelect').value;

    const res = await fetch(`/api/admin/orders/${currentOpenOrderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, courier, trackingNumber, paymentStatus })
    });

    if (res.ok) {
      showToast(`Order #${currentOpenOrderId} updated to ${status.toUpperCase()}!`, 'gold');
      document.getElementById('orderDetailModal').style.display = 'none';
      loadOrders();
      loadStats();
    }
  });

  // Copy Address
  document.getElementById('btnCopyAddress').addEventListener('click', () => {
    const name = document.getElementById('modalCustomerName').textContent;
    const phone = document.getElementById('modalCustomerPhone').textContent;
    const city = document.getElementById('modalCustomerCity').textContent;
    const addr = document.getElementById('modalCustomerAddress').textContent;

    const formatted = `Name: ${name}\nPhone: ${phone}\nAddress: ${addr}\nCity: ${city}`;
    navigator.clipboard.writeText(formatted);
    showToast('Customer shipping address copied to clipboard!', 'gold');
  });

  // WhatsApp Customer
  document.getElementById('btnMsgWhatsapp').addEventListener('click', () => {
    const phone = document.getElementById('modalCustomerPhone').textContent.replace(/[^0-9]/g, '');
    let cleanPhone = phone;
    if (cleanPhone.startsWith('0')) {
      cleanPhone = '92' + cleanPhone.substring(1);
    }
    const orderId = document.getElementById('orderModalId').textContent;
    const total = document.getElementById('modalTotal').textContent;
    const courier = document.getElementById('modalCourierSelect').value;
    const tracking = document.getElementById('modalTrackingNumber').value;

    let msg = `Salam from SK Aura Jewelry! ✨\nRegarding your Order ${orderId} (Total: ${total}).`;
    if (tracking && courier) {
      msg += `\nYour package is dispatched via ${courier} tracking number: ${tracking}. Track here: ${window.location.origin}/#track`;
    }
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  });

  // Print Invoice / Packing Slip
  document.getElementById('btnPrintPackingSlip').addEventListener('click', () => {
    printInvoice();
  });
}

async function loadOrders() {
  try {
    const res = await fetch('/api/admin/orders');
    if (!res.ok) return;
    const data = await res.json();
    cachedOrders = data.orders || [];

    // Check for newly arrived orders to alert the owner
    const previousKnownCount = knownOrderIds.size;
    let hasNewArrival = false;

    cachedOrders.forEach(o => {
      if (previousKnownCount > 0 && !knownOrderIds.has(o.id) && o.orderStatus === 'placed') {
        hasNewArrival = true;
      }
      knownOrderIds.add(o.id);
    });

    if (hasNewArrival) {
      playOrderChime();
      showToast('🔔 New Customer Order Placed!', 'gold');
    }

    renderOrders();
  } catch (err) {
    console.error('Orders loading error:', err);
  }
}

function renderOrders() {
  const tbody = document.getElementById('ordersTableBody');
  let list = [...cachedOrders];

  // Filter status
  if (orderStatusFilter !== 'all') {
    list = list.filter(o => o.orderStatus === orderStatusFilter);
  }

  // Filter search
  if (orderSearch.trim()) {
    const q = orderSearch.trim().toLowerCase();
    list = list.filter(o => 
      o.id.toLowerCase().includes(q) ||
      (o.customer.name && o.customer.name.toLowerCase().includes(q)) ||
      (o.customer.phone && o.customer.phone.toLowerCase().includes(q)) ||
      (o.customer.city && o.customer.city.toLowerCase().includes(q))
    );
  }

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" class="text-muted text-center p-4">No matching orders found.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(order => {
    const isPlaced = order.orderStatus === 'placed';
    const itemsCount = (order.items || []).reduce((sum, i) => sum + i.quantity, 0);

    return `
      <tr class="${isPlaced ? 'highlight-new' : ''}">
        <td>
          <strong>${order.id}</strong>
          ${isPlaced ? '<span class="badge badge-placed ml-1">NEW</span>' : ''}
        </td>
        <td>${new Date(order.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
        <td>
          <div class="font-weight-600">${order.customer.name}</div>
          <small class="text-muted">${order.customer.phone}</small>
        </td>
        <td>${order.customer.city}</td>
        <td>${itemsCount} pcs</td>
        <td><strong>${formatPkr(order.total)}</strong></td>
        <td class="text-success font-weight-bold">${formatPkr(order.orderProfit)}</td>
        <td><span class="badge badge-${order.paymentStatus}">${order.paymentStatus}</span></td>
        <td><span class="badge badge-${order.orderStatus}">${order.orderStatus}</span></td>
        <td>${order.courier ? `${order.courier} (${order.trackingNumber || 'Pending'})` : '<span class="text-muted">-</span>'}</td>
        <td>
          <button class="btn btn-gold btn-sm" onclick="openOrderDetail('${order.id}')">View</button>
        </td>
      </tr>
    `;
  }).join('');
}

window.openOrderDetail = function(orderId) {
  const order = cachedOrders.find(o => o.id === orderId);
  if (!order) return;

  currentOpenOrderId = order.id;

  document.getElementById('orderModalId').textContent = `Order #${order.id}`;
  document.getElementById('orderModalDate').textContent = `Placed on ${new Date(order.createdAt).toLocaleString()}`;

  document.getElementById('modalCustomerName').textContent = order.customer.name;
  document.getElementById('modalCustomerPhone').textContent = order.customer.phone;
  document.getElementById('modalCustomerCity').textContent = order.customer.city;
  document.getElementById('modalCustomerAddress').textContent = order.customer.address;
  document.getElementById('modalCustomerNotes').textContent = order.customer.notes || 'None';

  document.getElementById('modalOrderStatusSelect').value = order.orderStatus;
  document.getElementById('modalCourierSelect').value = order.courier || '';
  document.getElementById('modalTrackingNumber').value = order.trackingNumber || '';
  document.getElementById('modalPaymentStatusSelect').value = order.paymentStatus || 'unpaid';

  // Items table
  const tbody = document.getElementById('modalOrderItemsBody');
  tbody.innerHTML = order.items.map(i => {
    const profit = (i.unit_price_at_purchase - i.unit_cost_at_purchase) * i.quantity;
    return `
      <tr>
        <td style="display:flex;align-items:center;gap:10px;">
          <img src="${i.image || '/uploads/products/bracelet-flatlay.jpg'}" class="best-seller-thumb" style="width:36px;height:45px;">
          <div>
            <strong>${i.name}</strong><br>
            <small class="text-muted">${i.colour || '18K Gold'}</small>
          </div>
        </td>
        <td>${formatPkr(i.unit_price_at_purchase)}</td>
        <td class="text-muted">${formatPkr(i.unit_cost_at_purchase)}</td>
        <td>${i.quantity}</td>
        <td><strong>${formatPkr(i.total_price)}</strong></td>
        <td class="text-success font-weight-bold">${formatPkr(profit)}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('modalSubtotal').textContent = formatPkr(order.subtotal);
  document.getElementById('modalDiscount').textContent = `-${formatPkr(order.discount)}`;
  document.getElementById('modalDiscountCode').textContent = order.discountCode || 'None';
  document.getElementById('modalShipping').textContent = formatPkr(order.shipping);
  document.getElementById('modalTotal').textContent = formatPkr(order.total);
  document.getElementById('modalOrderProfit').textContent = formatPkr(order.orderProfit);

  // Timeline
  const timeline = document.getElementById('modalOrderTimeline');
  timeline.innerHTML = (order.history || []).map(h => `
    <div class="timeline-step">
      <strong>${h.status.toUpperCase()}</strong>: ${h.note || ''}
      <div class="timeline-time">${new Date(h.timestamp).toLocaleString()}</div>
    </div>
  `).join('');

  document.getElementById('orderDetailModal').style.display = 'flex';
};

// Start Polling for new orders every 20 seconds
function startOrderPolling() {
  if (pollInterval) clearInterval(pollInterval);
  pollInterval = setInterval(() => {
    loadOrders();
    loadStats();
  }, 20000);
}

// Print Invoice Function
function printInvoice() {
  const order = cachedOrders.find(o => o.id === currentOpenOrderId);
  if (!order) return;

  const printWindow = window.open('', '_blank');
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Packing Slip - ${order.id}</title>
      <style>
        body { font-family: 'Outfit', Arial, sans-serif; padding: 30px; color: #1C1917; line-height: 1.4; }
        .header { display: flex; justify-content: space-between; border-bottom: 2px solid #B8860B; padding-bottom: 15px; margin-bottom: 20px; }
        .brand { font-size: 24px; font-weight: bold; color: #B8860B; }
        .order-info { text-align: right; font-size: 14px; }
        .customer-box { background: #F7F5F0; padding: 15px; border-radius: 6px; margin-bottom: 20px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
        th { background: #E7E2D6; padding: 8px; text-align: left; font-size: 13px; }
        td { padding: 8px; border-bottom: 1px solid #E7E2D6; font-size: 13px; }
        .totals { float: right; width: 250px; }
        .totals div { display: flex; justify-content: space-between; margin-bottom: 5px; font-size: 13px; }
        .totals .final { font-size: 16px; font-weight: bold; border-top: 1px solid #000; padding-top: 5px; }
        .footer { clear: both; margin-top: 40px; text-align: center; font-size: 12px; color: #78716C; }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          <div class="brand">✨ SK Aura Jewelry</div>
          <div>Handcrafted Luxury & Waterproof Gold Jewellery</div>
          <div>WhatsApp: +92 300 1234567</div>
        </div>
        <div class="order-info">
          <h2>PACKING SLIP</h2>
          <div><strong>Order ID:</strong> ${order.id}</div>
          <div><strong>Date:</strong> ${new Date(order.createdAt).toLocaleDateString()}</div>
          <div><strong>Courier:</strong> ${order.courier || 'Pending'} (${order.trackingNumber || '-'})</div>
        </div>
      </div>

      <div class="customer-box">
        <strong>DELIVERY ADDRESS:</strong><br>
        <strong>${order.customer.name}</strong> (${order.customer.phone})<br>
        ${order.customer.address}<br>
        <strong>City:</strong> ${order.customer.city}<br>
        ${order.customer.notes ? `<em>Note: ${order.customer.notes}</em>` : ''}
      </div>

      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Colour</th>
            <th>Qty</th>
            <th>Price</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          ${order.items.map(i => `
            <tr>
              <td><strong>${i.name}</strong></td>
              <td>${i.colour || '18K Gold'}</td>
              <td>${i.quantity}</td>
              <td>Rs ${i.unit_price_at_purchase.toLocaleString()}</td>
              <td>Rs ${i.total_price.toLocaleString()}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div class="totals">
        <div><span>Subtotal:</span><span>Rs ${order.subtotal.toLocaleString()}</span></div>
        <div><span>Discount:</span><span>-Rs ${order.discount.toLocaleString()}</span></div>
        <div><span>Shipping:</span><span>Rs ${order.shipping.toLocaleString()}</span></div>
        <div class="final"><span>Total Payable:</span><span>Rs ${order.total.toLocaleString()}</span></div>
        <div><span>Payment Method:</span><span>${order.paymentMethod.toUpperCase()}</span></div>
      </div>

      <div class="footer">
        Thank you for choosing SK Aura Jewelry! ✨ Wear with love and stack with pride.
      </div>
      <script>
        window.onload = function() { window.print(); }
      </script>
    </body>
    </html>
  `;
  printWindow.document.write(html);
  printWindow.document.close();
}

// -------------------------------------------------------------
// SECTION 3: PRODUCTS & 4:5 PORTRAIT IMAGE CROP/COMPRESS
// -------------------------------------------------------------
let pendingImageUploads = 0;
let priceGuardConfirmedKey = null;

function updateProductSaveButtonState() {
  const submitBtn = document.getElementById('saveProductSubmitBtn');
  if (!submitBtn) return;
  if (pendingImageUploads > 0) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Uploading Photo...';
  } else {
    submitBtn.disabled = false;
    submitBtn.textContent = priceGuardConfirmedKey ? 'Confirm & Save Product' : 'Save Product';
  }
}

function showProductFormError(msg) {
  const errBox = document.getElementById('productFormError');
  if (!errBox) return;
  if (msg) {
    errBox.textContent = msg;
    errBox.style.display = 'block';
    const formEl = document.getElementById('productForm');
    if (formEl) formEl.scrollTop = 0;
  } else {
    errBox.textContent = '';
    errBox.style.display = 'none';
  }
}

function resetPriceGuardConfirmation() {
  priceGuardConfirmedKey = null;
  const notice = document.getElementById('priceConfirmNotice');
  if (notice) notice.style.display = 'none';
  updateProductSaveButtonState();
}

function setupProductsSection() {
  // Add Product Button
  document.getElementById('addProductBtn').addEventListener('click', () => {
    document.getElementById('productForm').reset();
    document.getElementById('editProductId').value = '';
    document.getElementById('productModalTitle').textContent = 'Add New Product';
    document.getElementById('prodPublishSwitch').checked = true; // Published live by default (toggle off for Draft)
    document.getElementById('prodSoldOutSwitch').checked = false;
    document.getElementById('imgPreview1').src = '/uploads/products/bracelet-flatlay.jpg';
    document.getElementById('imgPreview2').src = '/uploads/products/bracelet-wrist.jpg';
    document.getElementById('prodImage1').value = '/uploads/products/bracelet-flatlay.jpg';
    document.getElementById('prodImage2').value = '/uploads/products/bracelet-wrist.jpg';
    const st1 = document.getElementById('uploadStatus1');
    const st2 = document.getElementById('uploadStatus2');
    if (st1) st1.textContent = '';
    if (st2) st2.textContent = '';
    document.getElementById('priceWarningAlert').style.display = 'none';
    showProductFormError('');
    resetPriceGuardConfirmation();
    calculateLiveProfit();
    document.getElementById('productModal').style.display = 'flex';
  });

  // Bulk Price Button
  document.getElementById('bulkPriceBtn').addEventListener('click', () => {
    document.getElementById('bulkPriceModal').style.display = 'flex';
    document.getElementById('bulkPreviewBody').innerHTML = '<tr><td colspan="4" class="text-muted text-center">Click Preview to see changes</td></tr>';
  });

  // Price inputs change -> live profit & warning check
  ['prodSellingPrice', 'prodCostPrice'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
      resetPriceGuardConfirmation();
      calculateLiveProfit();
    });
  });

  // Swap Photos Button
  document.getElementById('swapImagesBtn').addEventListener('click', () => {
    const img1 = document.getElementById('prodImage1').value;
    const img2 = document.getElementById('prodImage2').value;

    document.getElementById('prodImage1').value = img2;
    document.getElementById('imgPreview1').src = img2;

    document.getElementById('prodImage2').value = img1;
    document.getElementById('imgPreview2').src = img1;

    showToast('Photo 1 and Photo 2 swapped!', 'gold');
  });

  // Setup Client-side 4:5 Crop & Upload Listeners
  setupImageCropper('fileInput1', 'imgPreview1', 'prodImage1', 'uploadStatus1');
  setupImageCropper('fileInput2', 'imgPreview2', 'prodImage2', 'uploadStatus2');

  // Product Form Save
  document.getElementById('productForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showProductFormError('');

    if (pendingImageUploads > 0) {
      showProductFormError('Please wait for the photo upload to finish before saving.');
      return;
    }

    const id = document.getElementById('editProductId').value;
    const name = (document.getElementById('prodName').value || '').trim();
    const rawSelling = document.getElementById('prodSellingPrice').value;
    const rawCost = document.getElementById('prodCostPrice').value;
    const rawStock = document.getElementById('prodStock').value;
    const rawOldPrice = document.getElementById('prodOldPrice').value;

    if (!name) {
      showProductFormError('Please enter a Product Name.');
      document.getElementById('prodName').focus();
      return;
    }

    const sellingPrice = Number(rawSelling);
    const costPrice = Number(rawCost);
    const stockVal = Number(rawStock);

    if (rawSelling === '' || Number.isNaN(sellingPrice) || sellingPrice < 0) {
      showProductFormError('Please enter a valid Selling Price (PKR).');
      document.getElementById('prodSellingPrice').focus();
      return;
    }

    if (rawCost === '' || Number.isNaN(costPrice) || costPrice < 0) {
      showProductFormError('Please enter a valid Cost Price (PKR).');
      document.getElementById('prodCostPrice').focus();
      return;
    }

    if (rawStock === '' || Number.isNaN(stockVal) || stockVal < 0) {
      showProductFormError('Please enter a valid Stock Quantity (0 or higher).');
      document.getElementById('prodStock').focus();
      return;
    }

    // Non-blocking inline Price & Loss Guard (avoids blocked browser confirm() dialogs)
    const guardWarnings = [];
    if (sellingPrice < 400 || sellingPrice > 800) {
      guardWarnings.push(`Selling price Rs ${sellingPrice} is outside standard Rs 400–800 range.`);
    }
    if (sellingPrice < costPrice) {
      guardWarnings.push(`Selling price (Rs ${sellingPrice}) is BELOW cost price (Rs ${costPrice}) — selling at a loss!`);
    }

    const guardKey = `${sellingPrice}:${costPrice}`;
    if (guardWarnings.length > 0 && priceGuardConfirmedKey !== guardKey) {
      priceGuardConfirmedKey = guardKey;
      const notice = document.getElementById('priceConfirmNotice');
      if (notice) {
        notice.innerHTML = `<strong>⚠️ Price Check:</strong> ${guardWarnings.join(' ')}<br>Click <strong>"Confirm & Save Product"</strong> below to save anyway.`;
        notice.style.display = 'block';
      }
      updateProductSaveButtonState();
      return;
    }

    const payload = {
      name,
      category: document.getElementById('prodCategory').value,
      description: document.getElementById('prodDesc').value,
      colour: document.getElementById('prodColour').value,
      selling_price: sellingPrice,
      old_price: rawOldPrice && Number(rawOldPrice) > 0 ? Number(rawOldPrice) : null,
      cost_price: costPrice,
      stock: stockVal,
      image_1: document.getElementById('prodImage1').value,
      image_2: document.getElementById('prodImage2').value,
      status: document.getElementById('prodPublishSwitch').checked ? 'published' : 'draft',
      is_sold_out: document.getElementById('prodSoldOutSwitch').checked
    };

    const submitBtn = document.getElementById('saveProductSubmitBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';

    try {
      const res = await fetch(id ? `/api/admin/products/${id}` : '/api/admin/products', {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        document.getElementById('productModal').style.display = 'none';
        resetPriceGuardConfirmation();
        const statusMsg = payload.status === 'published'
          ? (id ? 'Product updated & live on store!' : 'New product added & published on store!')
          : (id ? 'Product updated (Saved as Draft).' : 'Product saved as Draft! Click Publish in the table to show on store.');
        showToast(statusMsg, 'gold');
        loadProducts();
        loadInventory();
        loadStats();
      } else {
        if (res.status === 401) {
          setStoredToken('');
          showProductFormError('Your owner session expired. Please log in again.');
          showAuthView();
        } else {
          showProductFormError(data.error || `Failed to save product (Status ${res.status})`);
        }
      }
    } catch (err) {
      console.error('Save product error:', err);
      showProductFormError('Network error while saving product. Please check if the server is running.');
    } finally {
      updateProductSaveButtonState();
    }
  });

  // Bulk Price Preview
  document.getElementById('previewBulkBtn').addEventListener('click', async () => {
    const type = document.getElementById('bulkType').value;
    const value = document.getElementById('bulkValue').value;

    const res = await fetch('/api/admin/products/bulk-price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, value, previewOnly: true })
    });

    if (res.ok) {
      const data = await res.json();
      const tbody = document.getElementById('bulkPreviewBody');
      tbody.innerHTML = (data.preview || []).map(p => `
        <tr>
          <td><strong>${p.name}</strong></td>
          <td>${formatPkr(p.old_price)}</td>
          <td><strong class="text-gold">${formatPkr(p.new_price)}</strong></td>
          <td class="text-muted">${formatPkr(p.cost_price)}</td>
        </tr>
      `).join('');
    }
  });

  // Bulk Price Apply
  document.getElementById('applyBulkBtn').addEventListener('click', async () => {
    const type = document.getElementById('bulkType').value;
    const value = document.getElementById('bulkValue').value;

    if (!confirm('Apply this price change to ALL products immediately on the store?')) return;

    const res = await fetch('/api/admin/products/bulk-price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, value, previewOnly: false })
    });

    if (res.ok) {
      showToast('Bulk prices updated across store!', 'gold');
      document.getElementById('bulkPriceModal').style.display = 'none';
      loadProducts();
    }
  });
}

// Client-side automatic 4:5 portrait crop & canvas compressor
function setupImageCropper(fileInputId, previewImgId, hiddenInputId, statusElId) {
  const input = document.getElementById(fileInputId);
  if (!input) return;

  input.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const statusEl = statusElId ? document.getElementById(statusElId) : null;
    if (statusEl) {
      statusEl.textContent = 'Cropping & uploading...';
      statusEl.className = 'text-gold';
    }

    pendingImageUploads++;
    updateProductSaveButtonState();

    const finishUpload = () => {
      pendingImageUploads = Math.max(0, pendingImageUploads - 1);
      updateProductSaveButtonState();
      input.value = '';
    };

    const uploadBlob = async (blob, filename) => {
      if (!blob) {
        if (statusEl) {
          statusEl.textContent = 'Could not process image.';
          statusEl.className = 'text-danger';
        }
        showProductFormError('Could not process selected image file. Try a JPG or PNG image.');
        finishUpload();
        return;
      }

      const formData = new FormData();
      formData.append('image', blob, filename);

      try {
        const uploadRes = await fetch('/api/admin/upload', {
          method: 'POST',
          body: formData
        });
        const data = await uploadRes.json().catch(() => ({}));
        if (uploadRes.ok && data.url) {
          document.getElementById(hiddenInputId).value = data.url;
          document.getElementById(previewImgId).src = data.url;
          if (statusEl) {
            statusEl.textContent = 'Uploaded ✓';
            statusEl.className = 'text-success';
          }
          showToast('Photo cropped to 4:5 portrait & uploaded!', 'gold');
        } else {
          const msg = data.error || `Upload failed (Status ${uploadRes.status})`;
          if (statusEl) {
            statusEl.textContent = msg;
            statusEl.className = 'text-danger';
          }
          showProductFormError(msg);
          showToast(msg, 'error');
        }
      } catch (err) {
        console.error('Image upload failed', err);
        if (statusEl) {
          statusEl.textContent = 'Upload network error.';
          statusEl.className = 'text-danger';
        }
        showProductFormError('Image upload failed due to a network error. Please try again.');
      } finally {
        finishUpload();
      }
    };

    // Use HTML5 Canvas to crop to exact 4:5 portrait ratio (800x1000)
    const reader = new FileReader();
    reader.onerror = () => {
      if (statusEl) {
        statusEl.textContent = 'Failed to read file.';
        statusEl.className = 'text-danger';
      }
      showProductFormError('Could not read the selected image file.');
      finishUpload();
    };
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => {
        if (statusEl) {
          statusEl.textContent = 'Unsupported image format.';
          statusEl.className = 'text-danger';
        }
        showProductFormError('Unsupported image format. Please choose a JPG, PNG, or WebP photo.');
        finishUpload();
      };
      img.onload = () => {
        const targetW = 600;
        const targetH = 750;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');

        // Center crop math
        const imgRatio = img.width / img.height;
        const targetRatio = targetW / targetH; // 0.8
        let sx = 0, sy = 0, sWidth = img.width, sHeight = img.height;

        if (imgRatio > targetRatio) {
          sWidth = img.height * targetRatio;
          sx = (img.width - sWidth) / 2;
        } else {
          sHeight = img.width / targetRatio;
          sy = (img.height - sHeight) / 2;
        }

        ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetW, targetH);

        canvas.toBlob((blob) => {
          if (blob) {
            uploadBlob(blob, 'cropped_4_5.webp');
          } else {
            // Fallback to JPEG if browser lacks WebP toBlob support
            canvas.toBlob((jpgBlob) => {
              uploadBlob(jpgBlob, 'cropped_4_5.jpg');
            }, 'image/jpeg', 0.82);
          }
        }, 'image/webp', 0.82);
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function calculateLiveProfit() {
  const sellingPrice = Number(document.getElementById('prodSellingPrice').value) || 0;
  const costPrice = Number(document.getElementById('prodCostPrice').value) || 0;
  const profit = sellingPrice - costPrice;
  const margin = sellingPrice > 0 ? Math.round((profit / sellingPrice) * 100) : 0;

  document.getElementById('liveUnitProfit').textContent = formatPkr(profit);
  document.getElementById('liveMarginPercent').textContent = `${margin}%`;

  const warnAlert = document.getElementById('priceWarningAlert');
  if (sellingPrice > 0 && (sellingPrice < 400 || sellingPrice > 800)) {
    warnAlert.textContent = `Notice: Rs ${sellingPrice} is outside usual Rs 400-800 price range.`;
    warnAlert.style.display = 'block';
  } else if (sellingPrice > 0 && sellingPrice < costPrice) {
    warnAlert.textContent = `Warning: Selling price is below private cost price!`;
    warnAlert.style.display = 'block';
  } else {
    warnAlert.style.display = 'none';
  }
}

async function loadProducts() {
  try {
    const res = await fetch('/api/admin/products');
    if (!res.ok) return;
    const data = await res.json();
    cachedProducts = data.products || [];
    renderProducts();
  } catch (err) {
    console.error('Products load error:', err);
  }
}

function renderProducts() {
  const tbody = document.getElementById('productsTableBody');
  if (cachedProducts.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" class="text-muted text-center p-4">No products in catalog.</td></tr>';
    return;
  }

  tbody.innerHTML = cachedProducts.map((p, index) => {
    const isFirst = index === 0;
    const isLast = index === cachedProducts.length - 1;
    return `
      <tr>
        <td>
          <div style="display:flex;flex-direction:column;gap:2px;">
            <button class="btn btn-secondary btn-sm" style="padding:2px 6px;" ${isFirst ? 'disabled' : ''} onclick="moveProductOrder(${index}, -1)">▲</button>
            <button class="btn btn-secondary btn-sm" style="padding:2px 6px;" ${isLast ? 'disabled' : ''} onclick="moveProductOrder(${index}, 1)">▼</button>
          </div>
        </td>
        <td>
          <img src="${p.image_1 || '/uploads/products/bracelet-flatlay.jpg'}" class="product-row-thumb" alt="${p.name}">
        </td>
        <td>
          <strong>${p.name}</strong>
          <div class="text-muted" style="font-size:11px;">Colour: ${p.colour || 'Gold'}</div>
        </td>
        <td>${p.category}</td>
        <td>
          <div style="display:flex;align-items:center;gap:4px;">
            Rs <input type="number" class="inline-edit-input" value="${p.selling_price}" id="inlinePrice_${p.id}">
            <button class="btn btn-secondary btn-sm" style="padding:4px 6px;" title="Save price" onclick="quickSavePrice('${p.id}')">✓</button>
          </div>
        </td>
        <td class="text-muted">${formatPkr(p.cost_price)}</td>
        <td>
          <div class="text-success font-weight-bold">${formatPkr(p.unitProfit)}</div>
          <small class="text-gold font-weight-600">${p.marginPercent}% margin</small>
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:4px;">
            <input type="number" class="inline-edit-input" style="width:55px;" value="${p.stock}" id="inlineStock_${p.id}">
            <button class="btn btn-secondary btn-sm" style="padding:4px 6px;" title="Save stock" onclick="quickSaveStock('${p.id}')">✓</button>
          </div>
        </td>
        <td>
          <span class="badge badge-${p.is_sold_out ? 'soldout' : p.status}">
            ${p.is_sold_out ? 'Sold Out' : p.status}
          </span>
        </td>
        <td>
          <div class="action-btn-row">
            <button class="btn ${p.status === 'published' ? 'btn-secondary' : 'btn-gold'} btn-sm" onclick="toggleProductStatus('${p.id}', '${p.status === 'published' ? 'draft' : 'published'}')">
              ${p.status === 'published' ? 'Unpublish' : 'Publish'}
            </button>
            <button class="btn btn-secondary btn-sm" onclick="openEditProduct('${p.id}')">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="deleteProduct('${p.id}')">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

window.quickSavePrice = async function(id) {
  const newPrice = Number(document.getElementById(`inlinePrice_${id}`).value);
  const res = await fetch(`/api/admin/products/${id}/quick-edit`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selling_price: newPrice })
  });
  if (res.ok) {
    showToast(`Price updated to Rs ${newPrice}! (Reflected immediately on store)`, 'gold');
    loadProducts();
  }
};

window.quickSaveStock = async function(id) {
  const newStock = Number(document.getElementById(`inlineStock_${id}`).value);
  const res = await fetch(`/api/admin/products/${id}/quick-edit`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stock: newStock, is_sold_out: newStock <= 0 })
  });
  if (res.ok) {
    showToast(`Stock updated to ${newStock}!`, 'gold');
    loadProducts();
    loadInventory();
  }
};

window.toggleProductStatus = async function(id, nextStatus) {
  const res = await fetch(`/api/admin/products/${id}/quick-edit`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: nextStatus })
  });
  if (res.ok) {
    showToast(nextStatus === 'published' ? 'Product is now LIVE on the store!' : 'Product moved to Draft.', 'gold');
    loadProducts();
  }
};

window.openEditProduct = function(id) {
  const prod = cachedProducts.find(p => p.id === id);
  if (!prod) return;

  document.getElementById('editProductId').value = prod.id;
  document.getElementById('productModalTitle').textContent = 'Edit Product';
  document.getElementById('prodName').value = prod.name;
  document.getElementById('prodCategory').value = prod.category;
  document.getElementById('prodDesc').value = prod.description || '';
  document.getElementById('prodColour').value = prod.colour || '18K Gold';
  document.getElementById('prodSellingPrice').value = prod.selling_price;
  document.getElementById('prodOldPrice').value = prod.old_price || '';
  document.getElementById('prodCostPrice').value = prod.cost_price;
  document.getElementById('prodStock').value = prod.stock;
  document.getElementById('prodPublishSwitch').checked = prod.status === 'published';
  document.getElementById('prodSoldOutSwitch').checked = Boolean(prod.is_sold_out);

  document.getElementById('prodImage1').value = prod.image_1;
  document.getElementById('prodImage2').value = prod.image_2;
  document.getElementById('imgPreview1').src = prod.image_1;
  document.getElementById('imgPreview2').src = prod.image_2;
  const st1 = document.getElementById('uploadStatus1');
  const st2 = document.getElementById('uploadStatus2');
  if (st1) st1.textContent = '';
  if (st2) st2.textContent = '';

  showProductFormError('');
  resetPriceGuardConfirmation();
  calculateLiveProfit();
  document.getElementById('productModal').style.display = 'flex';
};

window.deleteProduct = async function(id) {
  if (confirm('Are you sure you want to delete this product? (If it was in past orders, it will be safely archived instead)')) {
    const res = await fetch(`/api/admin/products/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Product removed', 'gold');
      loadProducts();
    }
  }
};

window.moveProductOrder = async function(index, direction) {
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= cachedProducts.length) return;

  const temp = cachedProducts[index];
  cachedProducts[index] = cachedProducts[newIndex];
  cachedProducts[newIndex] = temp;

  const orderedIds = cachedProducts.map(p => p.id);
  await fetch('/api/admin/products/reorder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderedIds })
  });

  showToast('Store display order updated!', 'gold');
  renderProducts();
};

// -------------------------------------------------------------
// SECTION 4: OFFERS & DISCOUNTS
// -------------------------------------------------------------
let currentBannerTheme = 'gold';

function updateBannerPreview() {
  const preview = document.getElementById('bannerLivePreview');
  const previewText = document.getElementById('previewTextContent');
  const input = document.getElementById('announcementInput');
  const switchEl = document.getElementById('announcementEnabledSwitch');
  const isEnabled = switchEl ? switchEl.checked : true;
  const customRow = document.getElementById('customColorRow');
  const customBg = document.getElementById('bannerCustomBg');
  const customText = document.getElementById('bannerCustomText');

  if (!preview) return;

  // Visibility state
  if (!isEnabled) {
    preview.classList.add('is-hidden');
  } else {
    preview.classList.remove('is-hidden');
  }

  // Text content
  if (previewText) {
    const textVal = input ? input.value.trim() : '';
    previewText.textContent = textVal || 'Free shipping all across Pakistan on orders above Rs 1,500 ✨';
  }

  // Remove theme classes
  preview.classList.remove('theme-gold', 'theme-cream', 'theme-rosegold', 'theme-emerald', 'theme-black');

  if (currentBannerTheme === 'custom') {
    if (customRow) customRow.style.display = 'grid';
    if (customBg && customText) {
      preview.style.background = customBg.value;
      preview.style.color = customText.value;
      preview.style.border = '1px solid rgba(0,0,0,0.15)';
    }
  } else {
    if (customRow) customRow.style.display = 'none';
    preview.style.background = '';
    preview.style.color = '';
    preview.style.border = '';
    preview.classList.add(`theme-${currentBannerTheme}`);
  }
}

function setupOffersSection() {
  // Toggle Switch
  const switchEl = document.getElementById('announcementEnabledSwitch');
  if (switchEl) {
    switchEl.addEventListener('change', updateBannerPreview);
  }

  // Color Preset Buttons
  const presetBtns = document.querySelectorAll('.color-preset-btn');
  presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      presetBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentBannerTheme = btn.dataset.theme || 'gold';
      updateBannerPreview();
    });
  });

  // Custom Color inputs
  const customBg = document.getElementById('bannerCustomBg');
  const customBgText = document.getElementById('bannerCustomBgText');
  const customText = document.getElementById('bannerCustomText');
  const customTextColor = document.getElementById('bannerCustomTextColor');

  if (customBg && customBgText) {
    customBg.addEventListener('input', () => {
      customBgText.value = customBg.value;
      if (currentBannerTheme === 'custom') updateBannerPreview();
    });
    customBgText.addEventListener('input', () => {
      if (/^#[0-9A-Fa-f]{6}$/.test(customBgText.value)) {
        customBg.value = customBgText.value;
        if (currentBannerTheme === 'custom') updateBannerPreview();
      }
    });
  }

  if (customText && customTextColor) {
    customText.addEventListener('input', () => {
      customTextColor.value = customText.value;
      if (currentBannerTheme === 'custom') updateBannerPreview();
    });
    customTextColor.addEventListener('input', () => {
      if (/^#[0-9A-Fa-f]{6}$/.test(customTextColor.value)) {
        customText.value = customTextColor.value;
        if (currentBannerTheme === 'custom') updateBannerPreview();
      }
    });
  }

  // Announcement Text input
  const annInput = document.getElementById('announcementInput');
  if (annInput) {
    annInput.addEventListener('input', updateBannerPreview);
  }

  // Save Banner Settings button
  document.getElementById('saveAnnouncementBtn').addEventListener('click', async () => {
    const text = document.getElementById('announcementInput').value;
    const isEnabled = document.getElementById('announcementEnabledSwitch') ? document.getElementById('announcementEnabledSwitch').checked : true;
    const bgVal = document.getElementById('bannerCustomBg') ? document.getElementById('bannerCustomBg').value : '#C5A059';
    const textVal = document.getElementById('bannerCustomText') ? document.getElementById('bannerCustomText').value : '#1A1A1A';

    const saveBtn = document.getElementById('saveAnnouncementBtn');
    const originalText = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          announcementBar: text,
          announcementEnabled: isEnabled,
          announcementTheme: currentBannerTheme,
          announcementCustomBg: bgVal,
          announcementCustomText: textVal
        })
      });
      if (res.ok) {
        showToast(isEnabled ? 'Announcement banner updated & live on store!' : 'Announcement banner hidden on store!', 'gold');
      } else {
        showToast('Failed to save banner settings', 'danger');
      }
    } catch (err) {
      console.error('Save banner error:', err);
      showToast('Network error saving banner settings', 'danger');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = originalText;
    }
  });

  document.getElementById('addCouponBtn').addEventListener('click', () => {
    document.getElementById('couponForm').reset();
    document.getElementById('couponId').value = '';
    document.getElementById('couponModalTitle').textContent = 'Create Discount Code';
    document.getElementById('couponModal').style.display = 'flex';
  });

  document.getElementById('couponForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('couponId').value;
    const payload = {
      code: document.getElementById('discCode').value,
      type: document.getElementById('discType').value,
      value: Number(document.getElementById('discValue').value),
      minOrder: Number(document.getElementById('discMinOrder').value) || 0,
      startDate: document.getElementById('discStart').value || null,
      endDate: document.getElementById('discEnd').value || null,
      usageLimit: document.getElementById('discLimit').value ? Number(document.getElementById('discLimit').value) : null,
      isActive: document.getElementById('discActive').checked
    };

    let res;
    if (id) {
      res = await fetch(`/api/admin/discounts/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } else {
      res = await fetch('/api/admin/discounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    if (res.ok) {
      document.getElementById('couponModal').style.display = 'none';
      showToast('Discount code saved!', 'gold');
      loadOffers();
    }
  });
}

async function loadOffers() {
  try {
    const res = await fetch('/api/admin/discounts');
    if (!res.ok) return;
    const data = await res.json();
    renderDiscounts(data.discounts || []);

    const sRes = await fetch('/api/admin/settings');
    if (sRes.ok) {
      const sData = await sRes.json();
      const s = sData.settings || {};

      const input = document.getElementById('announcementInput');
      if (input) input.value = s.announcementBar || '';

      const switchEl = document.getElementById('announcementEnabledSwitch');
      if (switchEl) switchEl.checked = s.announcementEnabled !== false;

      currentBannerTheme = s.announcementTheme || 'gold';

      if (s.announcementCustomBg) {
        const bg = document.getElementById('bannerCustomBg');
        const bgT = document.getElementById('bannerCustomBgText');
        if (bg) bg.value = s.announcementCustomBg;
        if (bgT) bgT.value = s.announcementCustomBg;
      }
      if (s.announcementCustomText) {
        const txt = document.getElementById('bannerCustomText');
        const txtT = document.getElementById('bannerCustomTextColor');
        if (txt) txt.value = s.announcementCustomText;
        if (txtT) txtT.value = s.announcementCustomText;
      }

      document.querySelectorAll('.color-preset-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.theme === currentBannerTheme);
      });

      updateBannerPreview();
    }
  } catch (err) {
    console.error('Offers loading error:', err);
  }
}

function renderDiscounts(discounts) {
  const tbody = document.getElementById('discountsTableBody');
  if (discounts.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-muted text-center p-4">No discount codes created yet.</td></tr>';
    return;
  }

  tbody.innerHTML = discounts.map(d => `
    <tr>
      <td><strong>${d.code}</strong></td>
      <td class="text-gold font-weight-bold">${d.type === 'percent' ? `${d.value}% OFF` : `Rs ${d.value} OFF`}</td>
      <td>${d.minOrder ? formatPkr(d.minOrder) : 'No minimum'}</td>
      <td class="text-muted">${d.startDate || d.endDate ? `${d.startDate || 'Now'} to ${d.endDate || 'Ongoing'}` : 'Always active'}</td>
      <td><strong>${d.usedCount}</strong>${d.usageLimit ? ` / ${d.usageLimit}` : ' used'}</td>
      <td><span class="badge ${d.isActive ? 'badge-delivered' : 'badge-draft'}">${d.isActive ? 'Active' : 'Disabled'}</span></td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick="editCoupon('${d.id}')">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteCoupon('${d.id}')">Delete</button>
      </td>
    </tr>
  `).join('');
}

window.editCoupon = async function(id) {
  const res = await fetch('/api/admin/discounts');
  const data = await res.json();
  const d = (data.discounts || []).find(item => item.id === id);
  if (!d) return;

  document.getElementById('couponId').value = d.id;
  document.getElementById('couponModalTitle').textContent = 'Edit Discount Code';
  document.getElementById('discCode').value = d.code;
  document.getElementById('discType').value = d.type;
  document.getElementById('discValue').value = d.value;
  document.getElementById('discMinOrder').value = d.minOrder || '';
  document.getElementById('discStart').value = d.startDate || '';
  document.getElementById('discEnd').value = d.endDate || '';
  document.getElementById('discLimit').value = d.usageLimit || '';
  document.getElementById('discActive').checked = d.isActive;
  document.getElementById('couponModal').style.display = 'flex';
};

window.deleteCoupon = async function(id) {
  if (confirm('Delete this promo code?')) {
    await fetch(`/api/admin/discounts/${id}`, { method: 'DELETE' });
    showToast('Promo code removed', 'gold');
    loadOffers();
  }
};

// -------------------------------------------------------------
// SECTION 5: CUSTOMERS CRM
// -------------------------------------------------------------
function setupCustomersSection() {
  document.getElementById('customerSearchInput').addEventListener('input', (e) => {
    customerSearch = e.target.value;
    loadCustomers();
  });

  document.getElementById('exportCustomersCsvBtn').addEventListener('click', () => {
    window.location.href = '/api/admin/customers/export';
  });
}

async function loadCustomers() {
  try {
    const res = await fetch(`/api/admin/customers?search=${encodeURIComponent(customerSearch)}`);
    if (!res.ok) return;
    const data = await res.json();
    renderCustomers(data.customers || []);
  } catch (err) {
    console.error('Customers load error:', err);
  }
}

function renderCustomers(customers) {
  const tbody = document.getElementById('customersTableBody');
  if (customers.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-muted text-center p-4">No customer records found.</td></tr>';
    return;
  }

  tbody.innerHTML = customers.map(c => `
    <tr>
      <td><strong>${c.name}</strong></td>
      <td>${c.phone}</td>
      <td>${c.city}</td>
      <td><strong>${c.orderCount}</strong> orders</td>
      <td class="text-gold font-weight-bold">${formatPkr(c.totalSpent)}</td>
      <td class="text-muted">${new Date(c.lastOrderDate).toLocaleDateString()}</td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick='viewCustomerHistory(${JSON.stringify(c).replace(/'/g, "&apos;")})'>History</button>
      </td>
    </tr>
  `).join('');
}

window.viewCustomerHistory = function(customer) {
  document.getElementById('custModalName').textContent = customer.name;
  document.getElementById('custModalPhone').textContent = `${customer.phone} · ${customer.city}`;
  document.getElementById('custTotalOrders').textContent = customer.orderCount;
  document.getElementById('custTotalSpent').textContent = formatPkr(customer.totalSpent);

  const tbody = document.getElementById('custOrdersBody');
  tbody.innerHTML = (customer.orders || []).map(o => `
    <tr>
      <td><strong>${o.id}</strong></td>
      <td>${new Date(o.date).toLocaleDateString()}</td>
      <td class="text-gold font-weight-bold">${formatPkr(o.total)}</td>
      <td><span class="badge badge-${o.status}">${o.status}</span></td>
    </tr>
  `).join('');

  document.getElementById('customerModal').style.display = 'flex';
};

// -------------------------------------------------------------
// SECTION 6: INVENTORY & STOCK
// -------------------------------------------------------------
function setupInventorySection() {
  document.querySelectorAll('.inventory-filters .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.inventory-filters .chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      inventoryFilter = chip.dataset.invfilter;
      loadInventory();
    });
  });

  document.getElementById('saveThresholdBtn').addEventListener('click', async () => {
    const val = Number(document.getElementById('lowStockThresholdInput').value);
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lowStockThreshold: val })
    });
    if (res.ok) {
      showToast('Low stock threshold updated!', 'gold');
      loadInventory();
      loadStats();
    }
  });

  document.getElementById('quickAdjustForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const productId = document.getElementById('adjustProductSelect').value;
    const change = Number(document.getElementById('adjustChangeInput').value);
    const reason = document.getElementById('adjustReasonInput').value;

    const res = await fetch('/api/admin/inventory/adjust', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, change, reason })
    });

    if (res.ok) {
      showToast('Stock adjusted and audit logged!', 'gold');
      document.getElementById('quickAdjustForm').reset();
      loadInventory();
      loadProducts();
      loadStats();
    }
  });
}

async function loadInventory() {
  try {
    const res = await fetch('/api/admin/inventory');
    if (!res.ok) return;
    const data = await res.json();
    document.getElementById('lowStockThresholdInput').value = data.threshold;

    // Populate adjust product select
    const select = document.getElementById('adjustProductSelect');
    select.innerHTML = (data.inventory || []).map(p => `
      <option value="${p.id}">${p.name} (Current: ${p.stock})</option>
    `).join('');

    // Filter inventory list
    let list = data.inventory || [];
    if (inventoryFilter === 'low') {
      list = list.filter(p => p.isLowStock);
    } else if (inventoryFilter === 'out') {
      list = list.filter(p => p.isOutOfStock);
    }

    const tbody = document.getElementById('inventoryTableBody');
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-muted text-center p-4">No matching stock items.</td></tr>';
    } else {
      tbody.innerHTML = list.map(item => `
        <tr>
          <td style="display:flex;align-items:center;gap:10px;">
            <img src="${item.image_1 || '/uploads/products/bracelet-flatlay.jpg'}" class="best-seller-thumb" style="width:36px;height:45px;">
            <strong>${item.name}</strong>
          </td>
          <td>${item.category}</td>
          <td><strong style="font-size:16px;">${item.stock}</strong> units</td>
          <td>
            ${item.isOutOfStock ? '<span class="badge badge-soldout">Out of Stock</span>' :
              item.isLowStock ? '<span class="badge badge-placed">Low Stock</span>' :
              '<span class="badge badge-delivered">In Stock</span>'}
          </td>
          <td>
            <button class="btn btn-secondary btn-sm" onclick="prefillStockAdjust('${item.id}', '${item.name}')">+ / - Adjust</button>
          </td>
        </tr>
      `).join('');
    }

    // Render Audit Logs
    const logBody = document.getElementById('inventoryLogsBody');
    const logs = data.logs || [];
    if (logs.length === 0) {
      logBody.innerHTML = '<tr><td colspan="5" class="text-muted text-center p-3">No inventory adjustments recorded.</td></tr>';
    } else {
      logBody.innerHTML = logs.slice(0, 50).map(l => `
        <tr>
          <td>${new Date(l.timestamp).toLocaleString()}</td>
          <td><strong>${l.productName}</strong></td>
          <td class="${l.change >= 0 ? 'text-success' : 'text-danger'} font-weight-bold">${l.change >= 0 ? `+${l.change}` : l.change}</td>
          <td><strong>${l.newStock}</strong> pcs</td>
          <td class="text-muted">${l.reason}</td>
        </tr>
      `).join('');
    }
  } catch (err) {
    console.error('Inventory loading error:', err);
  }
}

window.prefillStockAdjust = function(id, name) {
  document.getElementById('adjustProductSelect').value = id;
  document.getElementById('adjustChangeInput').focus();
};

// -------------------------------------------------------------
// SECTION 7: SETTINGS
// -------------------------------------------------------------
function setupSettingsSection() {
  document.getElementById('saveAllSettingsBtn').addEventListener('click', saveStoreSettings);

  document.getElementById('accountSecurityForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('settingEmail').value;
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newSettingPassword').value;
    const twoFactorEnabled = document.getElementById('setting2FA').checked;

    const res = await fetch('/api/admin/account', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, currentPassword, newPassword, twoFactorEnabled })
    });

    const data = await res.json();
    if (res.ok) {
      showToast('Owner security settings updated!', 'gold');
      document.getElementById('currentPassword').value = '';
      document.getElementById('newSettingPassword').value = '';
      document.getElementById('sidebarOwnerEmail').textContent = data.email;
    } else {
      alert(data.error || 'Failed to update account security');
    }
  });
}

async function loadSettings() {
  try {
    const res = await fetch('/api/admin/settings');
    if (!res.ok) return;
    const data = await res.json();
    const s = data.settings;

    document.getElementById('settingShippingFee').value = s.shippingFee;
    document.getElementById('settingFreeShipping').value = s.freeShippingThreshold;
    document.getElementById('settingCod').checked = s.codEnabled;
    document.getElementById('settingBank').checked = s.bankDepositEnabled;

    if (s.bankDetails) {
      document.getElementById('settingBankName').value = s.bankDetails.bankName || '';
      document.getElementById('settingAccountTitle').value = s.bankDetails.accountTitle || '';
      document.getElementById('settingAccountNumber').value = s.bankDetails.accountNumber || '';
      document.getElementById('settingIban').value = s.bankDetails.iban || '';
    }

    document.getElementById('settingStoreName').value = s.storeName || '';
    document.getElementById('settingTagline').value = s.heroTagline || '';
    document.getElementById('settingWhatsApp').value = s.whatsappNumber || '';
    document.getElementById('settingInstagram').value = s.instagramLink || '';
    document.getElementById('settingAbout').value = s.aboutText || '';

    // Account
    const meRes = await fetch('/api/admin/auth/me');
    if (meRes.ok) {
      const meData = await meRes.json();
      document.getElementById('settingEmail').value = meData.email;
      document.getElementById('setting2FA').checked = Boolean(meData.twoFactorEnabled);
    }
  } catch (err) {
    console.error('Settings load error:', err);
  }
}

async function saveStoreSettings() {
  const payload = {
    shippingFee: Number(document.getElementById('settingShippingFee').value),
    freeShippingThreshold: Number(document.getElementById('settingFreeShipping').value),
    codEnabled: document.getElementById('settingCod').checked,
    bankDepositEnabled: document.getElementById('settingBank').checked,
    bankDetails: {
      bankName: document.getElementById('settingBankName').value,
      accountTitle: document.getElementById('settingAccountTitle').value,
      accountNumber: document.getElementById('settingAccountNumber').value,
      iban: document.getElementById('settingIban').value,
      instructions: 'Please transfer amount and send receipt screenshot to our WhatsApp.'
    },
    storeName: document.getElementById('settingStoreName').value,
    heroTagline: document.getElementById('settingTagline').value,
    whatsappNumber: document.getElementById('settingWhatsApp').value,
    instagramLink: document.getElementById('settingInstagram').value,
    aboutText: document.getElementById('settingAbout').value
  };

  const res = await fetch('/api/admin/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    showToast('Store settings saved! Updated live on customer store.', 'gold');
  }
}

// -------------------------------------------------------------
// MODAL CLOSE HELPERS
// -------------------------------------------------------------
function setupModalDismiss() {
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.dataset.close;
      const modal = document.getElementById(modalId);
      if (modal) modal.style.display = 'none';
    });
  });

  // Click outside modal
  window.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) {
      e.target.style.display = 'none';
    }
  });
}
