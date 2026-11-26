const express = require('express');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const Order = require('../models/Order');
const IdempotencyRecord = require('../models/IdempotencyRecord');
const { authenticate } = require('../middleware/auth');
const { calculateShipping } = require('../config/shipping');

const router = express.Router();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rollbackStock(decrementedItems) {
  for (const entry of decrementedItems) {
    await Product.updateOne(
      { _id: entry.productId },
      { $inc: { stock: entry.quantity } }
    );
  }
}

// POST /api/checkout
// - Never trusts prices, totals, or items from req.body
// - Enforces Idempotency-Key atomically via unique compound index (user + key)
// - Reduces stock with atomic conditional updates + all-or-nothing rollback
// - Empties cart on success
router.post('/', authenticate, async (req, res, next) => {
  const rawKey = req.get('Idempotency-Key');
  const idempotencyKey = typeof rawKey === 'string' ? rawKey.trim() : '';

  if (!idempotencyKey) {
    return res.status(400).json({ message: 'Idempotency-Key header is required' });
  }
  if (idempotencyKey.length > 128) {
    return res.status(400).json({ message: 'Idempotency-Key is too long (max 128 characters)' });
  }

  let idemRecord = null;
  let completed = false;
  const decremented = [];

  try {
    // 1. Atomically claim this Idempotency-Key for this user before touching stock
    try {
      idemRecord = await IdempotencyRecord.create({
        user: req.user._id,
        key: idempotencyKey,
        status: 'in_progress',
      });
    } catch (err) {
      if (err && err.code === 11000) {
        // Another request (past retry or simultaneous double-click) already claimed this key
        for (let attempt = 0; attempt < 30; attempt++) {
          const existing = await IdempotencyRecord.findOne({
            user: req.user._id,
            key: idempotencyKey,
          });
          if (!existing) {
            return res.status(409).json({
              message: 'Previous checkout attempt with this key did not complete. Please retry.',
            });
          }
          if (existing.status === 'completed' && existing.order) {
            const existingOrder = await Order.findById(existing.order);
            if (existingOrder) {
              res.set('X-Idempotent-Replay', 'true');
              return res.status(200).json({
                order: existingOrder,
                replayed: true,
                message: 'Idempotent replay: returning existing order without deducting stock again.',
              });
            }
          }
          await sleep(100);
        }
        return res.status(409).json({
          message: 'Checkout with this Idempotency-Key is still in progress. Please retry shortly.',
        });
      }
      throw err;
    }

    // 2. Load the customer's server-side cart (ignoring any prices/totals in req.body)
    const cart = await Cart.findOne({ user: req.user._id }).populate('items.product');
    if (!cart || !cart.items || cart.items.length === 0) {
      await IdempotencyRecord.deleteOne({ _id: idemRecord._id });
      return res.status(400).json({ message: 'Your cart is empty' });
    }

    // Validate every item exists and has a valid whole quantity >= 1
    for (const item of cart.items) {
      if (!item.product) {
        await IdempotencyRecord.deleteOne({ _id: idemRecord._id });
        return res.status(400).json({ message: 'One or more products in your cart no longer exist' });
      }
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        await IdempotencyRecord.deleteOne({ _id: idemRecord._id });
        return res.status(400).json({ message: `Invalid quantity for ${item.product.name}` });
      }
    }

    // Sort deterministically by product ID
    const sortedItems = [...cart.items].sort((a, b) =>
      a.product._id.toString().localeCompare(b.product._id.toString())
    );

    // 3. All-or-nothing atomic stock deduction
    const orderItems = [];
    let subtotal = 0;

    for (const item of sortedItems) {
      const updatedProduct = await Product.findOneAndUpdate(
        { _id: item.product._id, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
        { new: true }
      );

      if (!updatedProduct) {
        // Roll back ALL previously decremented products so zero stock changes
        await rollbackStock(decremented);
        await IdempotencyRecord.deleteOne({ _id: idemRecord._id });
        const freshProduct = await Product.findById(item.product._id);
        const available = freshProduct ? freshProduct.stock : 0;
        return res.status(400).json({
          message: `Insufficient stock for "${item.product.name}" (requested ${item.quantity}, available ${available}). Checkout failed and no stock was changed.`,
        });
      }

      decremented.push({ productId: updatedProduct._id, quantity: item.quantity });

      // Price is ALWAYS read from the database
      const unitPrice = updatedProduct.price;
      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;

      orderItems.push({
        product: updatedProduct._id,
        name: updatedProduct.name,
        unitPrice,
        quantity: item.quantity,
        lineTotal,
      });
    }

    // 4. Server-calculated subtotal, personal shipping rule, and total
    const shipping = calculateShipping(subtotal);
    const total = subtotal + shipping;

    // 5. Persist Order
    const order = await Order.create({
      user: req.user._id,
      items: orderItems,
      subtotal,
      shipping,
      total,
      status: 'placed',
      idempotencyKey,
    });

    // 6. Finalize idempotency record before emptying cart
    await IdempotencyRecord.updateOne(
      { _id: idemRecord._id },
      { $set: { status: 'completed', order: order._id } }
    );
    completed = true;

    // 7. Empty customer's cart on success
    await Cart.updateOne({ _id: cart._id }, { $set: { items: [] } });

    return res.status(201).json({
      order,
      replayed: false,
      message: 'Order placed successfully',
    });
  } catch (err) {
    if (!completed) {
      if (decremented.length > 0) {
        await rollbackStock(decremented).catch(() => {});
      }
      if (idemRecord) {
        await IdempotencyRecord.deleteOne({ _id: idemRecord._id }).catch(() => {});
      }
    }
    next(err);
  }
});

module.exports = router;
