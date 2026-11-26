const express = require('express');
const mongoose = require('mongoose');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { authenticate } = require('../middleware/auth');
const {
  ROLL_NUMBER_N,
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  calculateShipping,
} = require('../config/shipping');

const router = express.Router();

// Reads prices directly from the Product collection — never stored in Cart
async function buildCartPayload(userId) {
  const cart = await Cart.findOne({ user: userId }).populate('items.product');
  const rawItems = cart ? cart.items : [];

  const validItems = [];
  let subtotal = 0;

  for (const entry of rawItems) {
    if (!entry.product) continue;
    const unitPrice = entry.product.price;
    const lineTotal = unitPrice * entry.quantity;
    subtotal += lineTotal;
    validItems.push({
      productId: entry.product._id,
      name: entry.product.name,
      unitPrice,
      stock: entry.product.stock,
      quantity: entry.quantity,
      lineTotal,
    });
  }

  const shipping = calculateShipping(subtotal);
  const total = subtotal + shipping;

  return {
    items: validItems,
    subtotal,
    shipping,
    total,
    shippingRule: {
      rollNumberN: ROLL_NUMBER_N,
      flatShippingFee: FLAT_SHIPPING_FEE,
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    },
  };
}

router.use(authenticate);

// Get current customer's server-side cart with live DB prices and server-computed totals
router.get('/', async (req, res, next) => {
  try {
    const payload = await buildCartPayload(req.user._id);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// Add item to cart (or increment existing quantity)
router.post('/items', async (req, res, next) => {
  try {
    const { productId, quantity } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ message: 'Valid productId is required' });
    }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ message: 'Quantity must be a whole number of 1 or more' });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }
    if (product.stock < 1) {
      return res.status(400).json({ message: `${product.name} is currently out of stock` });
    }

    let cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      cart = new Cart({ user: req.user._id, items: [] });
    }

    const existing = cart.items.find((i) => i.product.toString() === product._id.toString());
    const desiredQty = existing ? existing.quantity + qty : qty;

    if (desiredQty > product.stock) {
      return res.status(400).json({
        message: `Cannot set quantity to ${desiredQty}. Only ${product.stock} in stock for ${product.name}.`,
      });
    }

    if (existing) {
      existing.quantity = desiredQty;
    } else {
      cart.items.push({ product: product._id, quantity: desiredQty });
    }

    await cart.save();
    const payload = await buildCartPayload(req.user._id);
    res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
});

// Change quantity of an item already in cart
router.patch('/items/:productId', async (req, res, next) => {
  try {
    const { productId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ message: 'Invalid productId' });
    }

    const qty = Number(req.body?.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ message: 'Quantity must be a whole number of 1 or more' });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }
    if (qty > product.stock) {
      return res.status(400).json({
        message: `Requested quantity (${qty}) exceeds available stock (${product.stock}) for ${product.name}.`,
      });
    }

    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      return res.status(404).json({ message: 'Cart not found' });
    }

    const item = cart.items.find((i) => i.product.toString() === productId);
    if (!item) {
      return res.status(404).json({ message: 'Item not found in cart' });
    }

    item.quantity = qty;
    await cart.save();

    const payload = await buildCartPayload(req.user._id);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// Remove an item from cart
router.delete('/items/:productId', async (req, res, next) => {
  try {
    const { productId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ message: 'Invalid productId' });
    }

    const cart = await Cart.findOne({ user: req.user._id });
    if (cart) {
      cart.items = cart.items.filter((i) => i.product.toString() !== productId);
      await cart.save();
    }

    const payload = await buildCartPayload(req.user._id);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
