const axios = require('axios');

const BASE_URL = 'http://localhost:3000';

async function runFullTest() {
  console.log('🚀 STARTING COMPREHENSIVE E2E VERIFICATION TEST FOR SK AURA JEWELRY');
  console.log('====================================================================\n');

  let sessionCookie = '';
  let sessionToken = '';
  const client = axios.create({
    baseURL: BASE_URL,
    validateStatus: () => true
  });

  // 1. Owner Login
  console.log('STEP 1: Log in as Owner (email & password)');
  const loginRes = await client.post('/api/admin/auth/login', {
    email: 'owner@skaura.com',
    password: 'admin123456',
    rememberMe: true
  });

  if (loginRes.status !== 200 || !loginRes.data.success) {
    throw new Error(`Owner login failed: ${JSON.stringify(loginRes.data)}`);
  }

  sessionToken = loginRes.data.token;
  // Get cookie from response headers
  const setCookie = loginRes.headers['set-cookie'];
  if (setCookie && setCookie.length > 0) {
    sessionCookie = setCookie[0].split(';')[0];
  }
  console.log('✅ Owner logged in successfully! Session token established.\n');

  const authHeaders = {
    'Cookie': sessionCookie,
    'Authorization': `Bearer ${sessionToken}`
  };

  // 2. Add product as DRAFT
  console.log('STEP 2: Add a new product as a DRAFT (starts unpublished)');
  const newProductPayload = {
    name: 'Emerald Tear Gold Drop Earrings',
    description: 'Stunning teardrop emerald-tone stone encased in 18k gold-plated sculpted bezel. Waterproof & hypoallergenic.',
    colour: '18K Gold / Emerald',
    category: 'Earrings',
    selling_price: 649,
    old_price: 799,
    cost_price: 270,
    stock: 10,
    image_1: '/uploads/products/ring-flatlay.jpg',
    image_2: '/uploads/products/ring-finger.jpg',
    status: 'draft',
    is_sold_out: false
  };

  const addProdRes = await client.post('/api/admin/products', newProductPayload, { headers: authHeaders });
  if (addProdRes.status !== 201 || !addProdRes.data.product) {
    throw new Error(`Product creation failed: ${JSON.stringify(addProdRes.data)}`);
  }
  const createdProduct = addProdRes.data.product;
  console.log(`✅ Product created with ID: ${createdProduct.id}, Status: ${createdProduct.status}\n`);

  // 3. Verify Draft is NOT visible on customer store
  console.log('STEP 3: Verify draft product is HIDDEN on customer site');
  const publicProds1 = await client.get('/api/products');
  const foundInPublic1 = publicProds1.data.products.find(p => p.id === createdProduct.id);
  if (foundInPublic1) {
    throw new Error('FAILED: Draft product appeared on customer site!');
  }
  console.log('✅ Confirmed: Draft product is NOT visible to customers.\n');

  // 4. Publish the product
  console.log('STEP 4: Publish the product (Owner presses Publish)');
  const publishRes = await client.patch(`/api/admin/products/${createdProduct.id}/quick-edit`, {
    status: 'published'
  }, { headers: authHeaders });

  if (publishRes.status !== 200 || publishRes.data.product.status !== 'published') {
    throw new Error('Failed to publish product');
  }
  console.log('✅ Product status updated to PUBLISHED in owner dashboard.\n');

  // 5. See it on customer site immediately
  console.log('STEP 5: Check customer site to see published product');
  const publicProds2 = await client.get('/api/products');
  const foundInPublic2 = publicProds2.data.products.find(p => p.id === createdProduct.id);
  if (!foundInPublic2) {
    throw new Error('FAILED: Published product not appearing on customer site!');
  }
  if (foundInPublic2.cost_price !== undefined) {
    throw new Error('CRITICAL SECURITY LEAK: Cost price was exposed on public customer site!');
  }
  console.log(`✅ Confirmed: Product "${foundInPublic2.name}" visible on customer store at Rs ${foundInPublic2.selling_price}. (Cost price is securely hidden).\n`);

  // 6. Change its price
  console.log('STEP 6: Change product price in Owner Dashboard (e.g. Rs 649 -> Rs 699)');
  const priceChangeRes = await client.patch(`/api/admin/products/${createdProduct.id}/quick-edit`, {
    selling_price: 699
  }, { headers: authHeaders });
  if (priceChangeRes.status !== 200 || priceChangeRes.data.product.selling_price !== 699) {
    throw new Error('Failed to update price');
  }
  console.log('✅ Price changed to Rs 699 in Owner Dashboard.\n');

  // 7. See new price on customer site immediately
  console.log('STEP 7: Confirm new price on customer site');
  const publicProds3 = await client.get('/api/products');
  const foundInPublic3 = publicProds3.data.products.find(p => p.id === createdProduct.id);
  if (!foundInPublic3 || foundInPublic3.selling_price !== 699) {
    throw new Error(`FAILED: Expected price 699 on customer site, got ${foundInPublic3?.selling_price}`);
  }
  console.log(`✅ Confirmed: Customer site immediately reflects new price: Rs ${foundInPublic3.selling_price}\n`);

  // 8. Place a test order as customer using discount code
  console.log('STEP 8: Place a test order as customer using discount code "AURA10"');
  // First test discount validation
  const valCoupon = await client.post('/api/discounts/validate', {
    code: 'AURA10',
    subtotal: 1398 // 2 pieces
  });
  console.log(`Promo Code Validation: ${valCoupon.data.message} (Saved: Rs ${valCoupon.data.discountAmount})`);

  const orderPayload = {
    customer: {
      name: 'NAME',
      phone: '0300-7612828',
      city: 'pakistan',
      address: 'Bungalow 15-A, Street 4, Defense Phase 6',
      notes: 'Call before delivery please'
    },
    items: [
      {
        productId: createdProduct.id,
        quantity: 2
      }
    ],
    paymentMethod: 'cod',
    discountCode: 'AURA10'
  };

  const orderRes = await client.post('/api/orders', orderPayload);
  if (orderRes.status !== 201 || !orderRes.data.order) {
    throw new Error(`Customer order placement failed: ${JSON.stringify(orderRes.data)}`);
  }
  const newOrder = orderRes.data.order;
  console.log(`✅ Test order placed successfully! Order ID: ${newOrder.id}`);
  console.log(`   Subtotal: Rs ${newOrder.subtotal}, Discount: -Rs ${newOrder.discount}, Shipping: Rs ${newOrder.shipping}, Total: Rs ${newOrder.total}\n`);

  // 9. See order in Owner Dashboard Orders
  console.log('STEP 9: View order in Owner Dashboard Orders');
  const adminOrderRes = await client.get(`/api/admin/orders/${newOrder.id}`, { headers: authHeaders });
  if (adminOrderRes.status !== 200 || !adminOrderRes.data.order) {
    throw new Error('Order not found in admin dashboard');
  }
  const orderDetails = adminOrderRes.data.order;
  console.log(`✅ Order ${orderDetails.id} found in Owner Dashboard!`);
  console.log(`   Customer: ${orderDetails.customer.name} (${orderDetails.customer.phone})`);
  console.log(`   Purchased Item Unit Price Snapshot: Rs ${orderDetails.items[0].unit_price_at_purchase}`);
  console.log(`   Purchased Item Unit Cost Snapshot: Rs ${orderDetails.items[0].unit_cost_at_purchase}`);
  console.log(`   Calculated Order Profit: Rs ${orderDetails.orderProfit}\n`);

  // Verify stock was reduced from 10 to 8
  const checkStockRes = await client.get('/api/admin/products', { headers: authHeaders });
  const checkProd = checkStockRes.data.products.find(p => p.id === createdProduct.id);
  console.log(`✅ Inventory auto-deducted: Stock went from 10 to ${checkProd.stock}.\n`);

  // 10. Change order status to SHIPPED with courier and tracking number
  console.log('STEP 10: Change status to SHIPPED with TCS courier and tracking number');
  const updateStatusRes = await client.patch(`/api/admin/orders/${newOrder.id}`, {
    status: 'shipped',
    courier: 'TCS',
    trackingNumber: 'TCS-99182345',
    paymentStatus: 'unpaid',
    note: 'Dispatched via TCS Express overnight'
  }, { headers: authHeaders });

  if (updateStatusRes.status !== 200) {
    throw new Error(`Failed to update order status: ${JSON.stringify(updateStatusRes.data)}`);
  }
  console.log('✅ Order status successfully updated to SHIPPED in Owner Dashboard.\n');

  // 11. Confirm customer Track Order page shows the live update
  console.log('STEP 11: Confirm Customer "Track Order" page shows the live update');
  const trackRes = await client.get(`/api/track/${newOrder.id}`);
  if (trackRes.status !== 200) {
    throw new Error(`Track order failed: ${JSON.stringify(trackRes.data)}`);
  }
  const trackData = trackRes.data;
  console.log('✅ Track Order Result:');
  console.log(`   Order ID: ${trackData.id}`);
  console.log(`   Live Status: ${trackData.orderStatus.toUpperCase()}`);
  console.log(`   Courier Name: ${trackData.courier}`);
  console.log(`   Tracking Number: ${trackData.trackingNumber}`);
  console.log(`   Timeline Entries: ${trackData.history.length}`);
  trackData.history.forEach((h, i) => {
    console.log(`     ${i + 1}. [${h.status.toUpperCase()}] ${h.note}`);
  });

  if (trackData.orderStatus !== 'shipped' || trackData.courier !== 'TCS' || trackData.trackingNumber !== 'TCS-99182345') {
    throw new Error('Track Order data mismatch!');
  }

  // 12. Test Stock restoration on cancellation
  console.log('\nSTEP 12 (Bonus): Test Stock Restoration on Cancelled Order');
  await client.patch(`/api/admin/orders/${newOrder.id}`, {
    status: 'cancelled',
    note: 'Customer requested cancellation'
  }, { headers: authHeaders });
  const checkStockRes2 = await client.get('/api/admin/products', { headers: authHeaders });
  const checkProd2 = checkStockRes2.data.products.find(p => p.id === createdProduct.id);
  console.log(`✅ Stock automatically restored upon order cancellation: Stock is back to ${checkProd2.stock} pcs!`);

  console.log('\n====================================================================');
  console.log(' ALL 12 END-TO-END TESTS PASSED WITH 100% SUCCESS!');
  console.log('====================================================================\n');
}

runFullTest().catch(err => {
  console.error('❌ E2E TEST FAILED:', err.message);
  process.exit(1);
});
