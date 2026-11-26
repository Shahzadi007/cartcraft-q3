const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const cartRoutes = require('./routes/cart');
const checkoutRoutes = require('./routes/checkout');
const orderRoutes = require('./routes/orders');
const {
  ROLL_NUMBER_N,
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
} = require('./config/shipping');

function createApp() {
  const app = express();

  const allowedOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  app.use(
    cors({
      origin: allowedOrigin,
      credentials: true,
      exposedHeaders: ['X-Idempotent-Replay'],
    })
  );

  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      app: 'CartCraft',
      shippingRule: {
        rollNumberN: ROLL_NUMBER_N,
        flatShippingFee: FLAT_SHIPPING_FEE,
        freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      },
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/checkout', checkoutRoutes);
  app.use('/api/orders', orderRoutes);

  // Global error handler
  app.use((err, req, res, next) => {
    console.error('[Server Error]', err.message);
    res.status(err.status || 500).json({
      message: err.message || 'Internal server error',
    });
  });

  return app;
}

module.exports = { createApp };
