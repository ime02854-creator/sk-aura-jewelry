# ✨ SK Aura Jewelry — Customer Store & Private Owner Dashboard

A unified e-commerce platform and owner management portal for **SK Aura Jewelry** (Waterproof & Anti-Tarnish 18K Gold Plated Jewellery), built with Express.js, Vanilla CSS, and a zero-dependency atomic JSON persistent database.

---

## 💎 Features

- **Customer Storefront (`/`)**:
  - Luxury champagne gold & cream branding with modern typography (`Cormorant Garamond` & `Outfit`).
  - Dynamic announcement bar (e.g. Free shipping above Rs 1,500) updated live from owner settings.
  - 4:5 portrait product grid with smooth flat-lay (Image 1) to on-wrist model view (Image 2) hover crossfade.
  - Interactive shopping bag drawer with live Free Shipping threshold meter and coupon code validator.
  - Complete checkout flow supporting Cash on Delivery (COD) and Meezan Bank Deposit.
  - Live **Track Order** timeline: immediate status updates from owner dashboard with courier & tracking numbers.
  - **Security**: Customer storefront contains zero links to the owner dashboard, and private cost prices, profit calculations, and customer CRM lists are never exposed to public APIs.

- **Private Owner Dashboard (`/admin`)**:
  - Secure single-owner authentication with salted PBKDF2/scrypt password hashing and 30-day "Remember Me" mobile phone session cookies.
  - Optional 2-Step Verification (2FA) with 6-digit one-time email code challenge.
  - "Forgot Password" email reset flow.
  - Rate-limited login attempts with temporary lockout against brute-force attacks.
  - **Dashboard Overview**: Today, 7 days, 30 days, this month, and custom date range filters. Real-time metric cards for sales, new waiting orders, low stock items, gross profit, and **NET profit** (subtracting manual operating expenses such as packaging and ad spend).
  - Interactive 30-day SVG trajectory chart of daily sales vs profit and Best Sellers volume ranking.
  - **Orders Management**: Live order sound chime, search by order number or customer phone, status updates (Placed, Confirmed, Shipped, Delivered, Cancelled, Returned), Courier assignment (TCS, Leopards, PostEx), one-click address copy, WhatsApp customer chat with pre-filled message, printable packing slip / invoice, and CSV export.
  - **Automatic Stock Restoration**: When an order is cancelled or returned, inventory is automatically restored.
  - **Product Catalog Management**: Quick inline price & stock editing, drag-and-drop / priority reordering, bulk price change (+/- PKR or %), typing-mistake guard for prices outside Rs 400 - Rs 800, loss warnings (selling price below cost price), soft archiving for products appearing in historical orders, and client-side automatic 4:5 portrait crop & canvas compression for JPG, PNG, and WebP uploads.
  - **Offers & Promos**: Coupon creator with usage limits and minimum order thresholds, and live announcement banner editor.
  - **Customer Directory (CRM)**: Aggregated customer spend, order history, and CSV export.
  - **Inventory & Audit Logs**: Stock threshold configuration, low stock / out of stock filtering, and stock adjustments with required reasons.
  - **Store Settings & Backup**: Shipping rates, payment gateways, brand contact info, password updates, "Log out of all devices" button, and 1-click database & CSV backups.

---

## 🚀 How to Run the Project

### 1. Prerequisites
- **Node.js** v18+ (tested on v24.21.0)
- **npm** v9+

### 2. Installation
Open your terminal in the project directory:
```bash
npm install
```

### 3. Starting the Server
```bash
node server.js
```
The server will start on port `3000` (or the next available port if port 3000 is occupied):
- **Customer Store**: [http://localhost:3000/](http://localhost:3000/)
- **Private Owner Dashboard**: [http://localhost:3000/admin](http://localhost:3000/admin)

---

## 🔐 First-Time Setup: Owner Credentials & Secrets

### Default Credentials
Upon the first run, the database is automatically seeded with default owner credentials:
- **Email**: `owner@skaura.com`
- **Password**: `admin123456`

### Setting Custom Credentials via Environment Variables
You can configure the initial owner email and password, as well as port and secrets, using environment variables before running `node server.js`:

```powershell
# In Windows PowerShell:
$env:PORT="3000"
$env:OWNER_EMAIL="owner@skaura.com"
$env:OWNER_PASSWORD="YourStrongPassword123"
node server.js
```

Or on Linux/macOS:
```bash
PORT=3000 OWNER_EMAIL="owner@skaura.com" OWNER_PASSWORD="YourStrongPassword123" node server.js
```

### Where to Store Environment Secrets
Create a `.env` file in the root of the project:
```env
PORT=3000
OWNER_EMAIL=owner@skaura.com
OWNER_PASSWORD=YourStrongPassword123
SESSION_SECRET=skaura_secret_key_849203810
```

> **Note**: You can also change the owner email and password at any time directly inside the Owner Dashboard under the **Settings -> Owner Security** tab.
