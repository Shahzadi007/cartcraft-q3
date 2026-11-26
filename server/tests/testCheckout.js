/**
 * Automated Verification Suite for CartCraft (Question 3)
 * Candidate: Kishwar Shahzadi | Roll No: HM-2025-1024-474 (N = 474)
 *
 * Verifies:
 *  1. Personal shipping rules (flat fee 524, free shipping >= 1474) & server ignores tampered client prices
 *  2. Same Idempotency-Key sent TWICE concurrently + sequentially -> 1 order, stock deducted ONCE
 *  3. Cart emptied after successful checkout
 *  4. All-or-nothing atomic stock rollback when one item lacks sufficient stock
 *  5. Owner-only / Admin access on GET /api/orders/:id
 *  6. Double / concurrent POST /api/orders/:id/cancel restores stock EXACTLY ONCE
 */

require('dotenv').config();
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../app');
const Product = require('../models/Product');
const Order = require('../models/Order');
const {
  ROLL_NUMBER_N,
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
} = require('../config/shipping');

async function apiRequest(baseUrl, path, { method = 'GET', token, headers = {}, body } = {}) {
  const reqHeaders = { 'Content-Type': 'application/json', ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, data };
}

async function runTests() {
  const mongod = await MongoMemoryServer.create({
    binary: { version: process.env.MONGOMS_VERSION || '7.0.14' },
  });
  await mongoose.connect(mongod.getUri());
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  console.log('===================================================================');
  console.log(' CartCraft Safe Checkout & Idempotency Test Suite');
  console.log(' Candidate: Kishwar Shahzadi | Roll No: HM-2025-1024-474 (N = 474)');
  console.log(` Personal Shipping Rule: Flat = ${FLAT_SHIPPING_FEE}, Free >= ${FREE_SHIPPING_THRESHOLD}`);
  console.log('===================================================================\n');

  try {
    // 1. Register Admin + 2 Customers
    const adminRes = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Admin User', email: 'admin@test.com', password: 'Password123', role: 'Admin' },
    });
    assert.strictEqual(adminRes.status, 201);
    const adminToken = adminRes.data.token;

    const cust1Res = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Kishwar Shahzadi', email: 'kishwarshahzadi05@gmail.com', password: 'Password123', role: 'Customer' },
    });
    assert.strictEqual(cust1Res.status, 201);
    const cust1Token = cust1Res.data.token;

    const cust2Res = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Other Customer', email: 'other@test.com', password: 'Password123', role: 'Customer' },
    });
    assert.strictEqual(cust2Res.status, 201);
    const cust2Token = cust2Res.data.token;

    // 2. Admin creates products
    const p1Res = await apiRequest(baseUrl, '/api/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Mechanical Keyboard', price: 1200, stock: 5 },
    });
    assert.strictEqual(p1Res.status, 201);
    const p1 = p1Res.data.product;

    const p2Res = await apiRequest(baseUrl, '/api/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Limited Desk Mat', price: 400, stock: 2 },
    });
    assert.strictEqual(p2Res.status, 201);
    const p2 = p2Res.data.product;

    // Customer cannot create products (403)
    const forbiddenProd = await apiRequest(baseUrl, '/api/products', {
      method: 'POST',
      token: cust1Token,
      body: { name: 'Hack Product', price: 1, stock: 99 },
    });
    assert.strictEqual(forbiddenProd.status, 403);
    console.log('[PASS] Test 1: Role enforcement (Admin creates products, Customer blocked with 403)');

    // 3. Add Keyboard (price 1200, qty 1) -> subtotal 1200 (< 1474) -> shipping MUST be 524, total = 1724
    const addRes = await apiRequest(baseUrl, '/api/cart/items', {
      method: 'POST',
      token: cust1Token,
      body: { productId: p1._id, quantity: 1 },
    });
    assert.strictEqual(addRes.status, 200);
    assert.strictEqual(addRes.data.subtotal, 1200);
    assert.strictEqual(addRes.data.shipping, 524);
    assert.strictEqual(addRes.data.total, 1724);

    // 4. Send SAME Idempotency-Key TWICE simultaneously + attempt price tampering in body!
    const idemKey = 'idem-test-key-474-001';
    const [chk1, chk2] = await Promise.all([
      apiRequest(baseUrl, '/api/checkout', {
        method: 'POST',
        token: cust1Token,
        headers: { 'Idempotency-Key': idemKey },
        body: { price: 1, subtotal: 1, shipping: 0, total: 1 }, // tampered payload MUST be ignored
      }),
      apiRequest(baseUrl, '/api/checkout', {
        method: 'POST',
        token: cust1Token,
        headers: { 'Idempotency-Key': idemKey },
        body: { price: 1, subtotal: 1, shipping: 0, total: 1 },
      }),
    ]);

    // Sequential 3rd retry with the same key
    const chk3 = await apiRequest(baseUrl, '/api/checkout', {
      method: 'POST',
      token: cust1Token,
      headers: { 'Idempotency-Key': idemKey },
    });

    assert.ok([200, 201].includes(chk1.status), `Unexpected status chk1=${chk1.status}`);
    assert.ok([200, 201].includes(chk2.status), `Unexpected status chk2=${chk2.status}`);
    assert.strictEqual(chk3.status, 200);
    assert.strictEqual(chk3.data.replayed, true);

    const orderId = chk1.data.order._id;
    assert.strictEqual(chk2.data.order._id, orderId, 'Concurrent duplicate key returned different order!');
    assert.strictEqual(chk3.data.order._id, orderId, 'Sequential duplicate key returned different order!');

    // Verify server pricing & personal shipping rule (524) ignored tampered body
    assert.strictEqual(chk1.data.order.subtotal, 1200);
    assert.strictEqual(chk1.data.order.shipping, 524);
    assert.strictEqual(chk1.data.order.total, 1724);

    // Verify ONLY ONE order was created and stock dropped from 5 -> 4 (NOT 3 or 2!)
    const orderCount = await Order.countDocuments({ user: cust1Res.data.user.id });
    assert.strictEqual(orderCount, 1);
    const p1AfterCheckout = await Product.findById(p1._id);
    assert.strictEqual(p1AfterCheckout.stock, 4);

    // Verify cart is now empty
    const cartAfter = await apiRequest(baseUrl, '/api/cart', { token: cust1Token });
    assert.strictEqual(cartAfter.data.items.length, 0);

    console.log(`[PASS] Test 2: Same Idempotency-Key ("${idemKey}") sent twice concurrently + retried:`);
    console.log(`       -> Returned identical Order ID: ${orderId}`);
    console.log(`       -> Tampered client price=1 ignored; server computed subtotal=1200, shipping=524, total=1724`);
    console.log(`       -> Orders in DB: ${orderCount} | Keyboard stock: 5 -> ${p1AfterCheckout.stock} (deducted ONCE)`);
    console.log(`       -> Cart emptied after checkout: ${cartAfter.data.items.length} items remaining`);

    // 5. Test Free Shipping threshold (subtotal >= 1474 -> shipping = 0)
    await apiRequest(baseUrl, '/api/cart/items', {
      method: 'POST',
      token: cust1Token,
      body: { productId: p1._id, quantity: 2 }, // 2 * 1200 = 2400 >= 1474 -> shipping = 0
    });
    const freeShipRes = await apiRequest(baseUrl, '/api/checkout', {
      method: 'POST',
      token: cust1Token,
      headers: { 'Idempotency-Key': 'idem-test-key-474-free-ship' },
    });
    assert.strictEqual(freeShipRes.status, 201);
    assert.strictEqual(freeShipRes.data.order.subtotal, 2400);
    assert.strictEqual(freeShipRes.data.order.shipping, 0);
    assert.strictEqual(freeShipRes.data.order.total, 2400);
    console.log('[PASS] Test 3: Free shipping applied when subtotal (2400) >= 1474 (shipping = 0, total = 2400)');

    // 6. Test All-or-Nothing Atomic Stock Rollback on low stock
    // Keyboard currently has stock=2, Desk Mat has stock=2
    // Customer 1 adds 1 Keyboard + 2 Desk Mats to cart
    await apiRequest(baseUrl, '/api/cart/items', {
      method: 'POST',
      token: cust1Token,
      body: { productId: p1._id, quantity: 1 },
    });
    await apiRequest(baseUrl, '/api/cart/items', {
      method: 'POST',
      token: cust1Token,
      body: { productId: p2._id, quantity: 2 },
    });
    // Now Admin reduces Desk Mat stock to 1 before Customer 1 checks out (simulating concurrent buyer)
    await Product.updateOne({ _id: p2._id }, { $set: { stock: 1 } });

    const p1StockBeforeFail = (await Product.findById(p1._id)).stock; // 2
    const p2StockBeforeFail = (await Product.findById(p2._id)).stock; // 1

    const failedCheckout = await apiRequest(baseUrl, '/api/checkout', {
      method: 'POST',
      token: cust1Token,
      headers: { 'Idempotency-Key': 'idem-test-key-474-low-stock' },
    });
    assert.strictEqual(failedCheckout.status, 400);

    const p1StockAfterFail = (await Product.findById(p1._id)).stock;
    const p2StockAfterFail = (await Product.findById(p2._id)).stock;
    assert.strictEqual(p1StockAfterFail, p1StockBeforeFail, 'Keyboard stock was NOT rolled back!');
    assert.strictEqual(p2StockAfterFail, p2StockBeforeFail, 'Desk Mat stock changed on failed checkout!');
    console.log(`[PASS] Test 4: All-or-nothing rollback on low stock (Keyboard remained ${p1StockAfterFail}, Desk Mat remained ${p2StockAfterFail})`);

    // 7. Test Owner-only / Admin access on GET /api/orders/:id
    const ownerView = await apiRequest(baseUrl, `/api/orders/${orderId}`, { token: cust1Token });
    const adminView = await apiRequest(baseUrl, `/api/orders/${orderId}`, { token: adminToken });
    const otherView = await apiRequest(baseUrl, `/api/orders/${orderId}`, { token: cust2Token });
    assert.strictEqual(ownerView.status, 200);
    assert.strictEqual(adminView.status, 200);
    assert.strictEqual(otherView.status, 403);
    console.log('[PASS] Test 5: Order access control (Owner: 200, Admin: 200, Other Customer: 403)');

    // 8. Test Double / Concurrent Cancel restores stock EXACTLY ONCE
    const stockBeforeCancel = (await Product.findById(p1._id)).stock; // 2
    const [can1, can2] = await Promise.all([
      apiRequest(baseUrl, `/api/orders/${orderId}/cancel`, { method: 'POST', token: cust1Token }),
      apiRequest(baseUrl, `/api/orders/${orderId}/cancel`, { method: 'POST', token: cust1Token }),
    ]);
    const can3 = await apiRequest(baseUrl, `/api/orders/${orderId}/cancel`, {
      method: 'POST',
      token: cust1Token,
    });

    assert.strictEqual(can1.status, 200);
    assert.strictEqual(can2.status, 200);
    assert.strictEqual(can3.status, 200);
    const restoredFlags = [can1.data.stockRestored, can2.data.stockRestored, can3.data.stockRestored].filter(Boolean);
    assert.strictEqual(restoredFlags.length, 1, 'Stock must be restored by exactly ONE cancel call!');

    const stockAfterCancel = (await Product.findById(p1._id)).stock;
    assert.strictEqual(stockAfterCancel, stockBeforeCancel + 1);
    console.log(
      `[PASS] Test 6: Concurrent + repeated cancel on order ${orderId}: stock restored EXACTLY ONCE (${stockBeforeCancel} -> ${stockAfterCancel})`
    );

    console.log('\nALL 6 VERIFICATION TESTS PASSED SUCCESSFULLY!');
  } finally {
    server.close();
    await mongoose.disconnect();
    await mongod.stop();
  }
}

runTests().catch((err) => {
  console.error('\n[FAIL] Test suite failed:', err);
  process.exit(1);
});
