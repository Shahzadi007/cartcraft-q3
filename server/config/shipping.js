// Personal shipping rules derived from Roll Number: HM-2025-1024-474 (N = 474)
// Flat shipping fee = 50 + N
// Free shipping threshold = 1000 + N (all amounts in whole currency units)

const ROLL_NUMBER_N = Number.parseInt(process.env.ROLL_NUMBER_N || '474', 10);
const FLAT_SHIPPING_FEE = 50 + ROLL_NUMBER_N;       // 50 + 474 = 524
const FREE_SHIPPING_THRESHOLD = 1000 + ROLL_NUMBER_N; // 1000 + 474 = 1474

function calculateShipping(subtotal) {
  if (!Number.isInteger(subtotal) || subtotal < 0) {
    throw new Error('Subtotal must be a non-negative whole integer');
  }
  if (subtotal === 0) return 0;
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;
}

module.exports = {
  ROLL_NUMBER_N,
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  calculateShipping,
};
