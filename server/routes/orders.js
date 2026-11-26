const express = require('express');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// GET /api/orders — lists ONLY the signed-in user's orders
router.get('/', async (req, res, next) => {
  try {
    const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

// GET /api/orders/:id — works ONLY for the owner or an Admin
router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const isOwner = order.user.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'Admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Forbidden: you do not have access to this order' });
    }

    res.json({ order });
  } catch (err) {
    next(err);
  }
});

// POST /api/orders/:id/cancel — restores stock EXACTLY ONCE, even if called twice concurrently
router.post('/:id/cancel', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID' });
    }

    const existing = await Order.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const isOwner = existing.user.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'Admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Forbidden: you cannot cancel another customer’s order' });
    }

    // Atomic conditional transition: only ONE request can flip 'placed' -> 'cancelled'
    const cancelledOrder = await Order.findOneAndUpdate(
      { _id: existing._id, status: 'placed' },
      { $set: { status: 'cancelled', cancelledAt: new Date() } },
      { new: true }
    );

    if (!cancelledOrder) {
      // Order was already cancelled (or another concurrent cancel request already won)
      const currentOrder = await Order.findById(existing._id);
      return res.status(200).json({
        order: currentOrder,
        stockRestored: false,
        message: 'Order is already cancelled; stock was not restored a second time.',
      });
    }

    // Restore stock for each ordered item exactly once
    for (const item of cancelledOrder.items) {
      await Product.updateOne(
        { _id: item.product },
        { $inc: { stock: item.quantity } }
      );
    }

    res.status(200).json({
      order: cancelledOrder,
      stockRestored: true,
      message: 'Order cancelled and stock restored.',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
