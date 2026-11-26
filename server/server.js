require('dotenv').config();
const mongoose = require('mongoose');
const { createApp } = require('./app');
const { seedDatabase } = require('./seed');
const {
  ROLL_NUMBER_N,
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
} = require('./config/shipping');

const PORT = Number(process.env.PORT || 5000);

async function start() {
  let mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/cartcraft';
  let memoryServer = null;

  if (process.env.USE_MEMORY_DB === 'true') {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create({
      binary: { version: process.env.MONGOMS_VERSION || '7.0.14' },
    });
    mongoUri = memoryServer.getUri();
    console.log('[DB] Running with in-memory MongoDB instance');
  }

  await mongoose.connect(mongoUri);
  console.log(`[DB] Connected to MongoDB`);

  await seedDatabase();
  console.log('[DB] Default test accounts and sample products ready');

  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`[CartCraft] API running at http://localhost:${PORT}`);
    console.log(
      `[CartCraft] Personal Shipping Rule (N=${ROLL_NUMBER_N}): Flat fee = ${FLAT_SHIPPING_FEE}, Free shipping when subtotal >= ${FREE_SHIPPING_THRESHOLD}`
    );
  });

  const shutdown = async () => {
    server.close();
    await mongoose.disconnect();
    if (memoryServer) await memoryServer.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start CartCraft server:', err);
  process.exit(1);
});
