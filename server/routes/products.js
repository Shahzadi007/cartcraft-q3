const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// Customers and Admins can list products
router.get('/', async (req, res, next) => {
  try {
    const products = await Product.find().sort({ createdAt: 1 });
    res.json({ products });
  } catch (err) {
    next(err);
  }
});

// Admin creates a product (name, price, stock)
router.post('/', authenticate, requireRole('Admin'), async (req, res, next) => {
  try {
    const { name, price, stock } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Product name is required' });
    }
    const parsedPrice = Number(price);
    const parsedStock = Number(stock);

    if (!Number.isInteger(parsedPrice) || parsedPrice < 1) {
      return res.status(400).json({ message: 'Price must be a whole integer of at least 1' });
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      return res.status(400).json({ message: 'Stock must be a whole integer of 0 or more' });
    }

    const product = await Product.create({
      name: name.trim(),
      price: parsedPrice,
      stock: parsedStock,
    });

    res.status(201).json({ product });
  } catch (err) {
    next(err);
  }
});

// Admin updates product stock/price/name (handy for managing inventory & testing low-stock cases)
router.patch('/:id', authenticate, requireRole('Admin'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid product ID' });
    }

    const updates = {};
    if (req.body.name !== undefined) {
      if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
        return res.status(400).json({ message: 'Product name cannot be empty' });
      }
      updates.name = req.body.name.trim();
    }
    if (req.body.price !== undefined) {
      const parsedPrice = Number(req.body.price);
      if (!Number.isInteger(parsedPrice) || parsedPrice < 1) {
        return res.status(400).json({ message: 'Price must be a whole integer of at least 1' });
      }
      updates.price = parsedPrice;
    }
    if (req.body.stock !== undefined) {
      const parsedStock = Number(req.body.stock);
      if (!Number.isInteger(parsedStock) || parsedStock < 0) {
        return res.status(400).json({ message: 'Stock must be a whole integer of 0 or more' });
      }
      updates.stock = parsedStock;
    }

    const product = await Product.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    res.json({ product });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
