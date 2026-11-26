require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const Product = require('./models/Product');

async function seedDatabase() {
  const existingAdmin = await User.findOne({ email: 'admin@cartcraft.com' });
  if (!existingAdmin) {
    await User.create({
      name: 'CartCraft Admin',
      email: 'admin@cartcraft.com',
      password: 'Admin123!',
      role: 'Admin',
    });
  }

  const existingCustomer = await User.findOne({ email: 'kishwarshahzadi05@gmail.com' });
  if (!existingCustomer) {
    await User.create({
      name: 'Kishwar Shahzadi',
      email: 'kishwarshahzadi05@gmail.com',
      password: 'Customer123!',
      role: 'Customer',
    });
  }

  const existingCustomer2 = await User.findOne({ email: 'customer2@cartcraft.com' });
  if (!existingCustomer2) {
    await User.create({
      name: 'Test Customer 2',
      email: 'customer2@cartcraft.com',
      password: 'Customer123!',
      role: 'Customer',
    });
  }

  const productCount = await Product.countDocuments();
  if (productCount === 0) {
    await Product.insertMany([
      { name: 'Wireless Mechanical Keyboard', price: 1200, stock: 10 },
      { name: 'Ergonomic Wireless Mouse', price: 650, stock: 8 },
      { name: 'USB-C Multiport Hub', price: 850, stock: 5 },
      { name: 'Limited Edition Desk Mat', price: 500, stock: 2 },
    ]);
  }
}

if (require.main === module) {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/cartcraft';
  mongoose
    .connect(mongoUri)
    .then(async () => {
      await seedDatabase();
      console.log('Database seeded successfully.');
      await mongoose.disconnect();
    })
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
