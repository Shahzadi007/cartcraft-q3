# CartCraft — Shopping Cart & Safe Checkout (Question 3)

**Candidate:** Kishwar Shahzadi  
**Roll Number:** HM-2025-1024-474 (`N = 474`)  
**Email:** kishwarshahzadi05@gmail.com  
**Repository:** https://github.com/Shahzadi007/cartcraft-q3  
**Subject:** Hunarmand Punjab — MERN Stack Web Development Final Examination

---

## Personal Rules (`N = 474`)
- **Flat Shipping Fee:** `50 + 474 = 524` (whole currency units)
- **Free Shipping Threshold:** Order subtotal `>= 1000 + 474 = 1474` (shipping = `0`)
- All prices, subtotals, shipping fees, and totals are calculated strictly on the server from live MongoDB product prices.

---

## Key Features Implemented
- **JWT Authentication & Roles:** Register/login as `Admin` or `Customer`. Admins create/update products; Customers browse products, manage server-side carts, checkout, and view/cancel their own orders.
- **Server-Side Cart (`Cart` model):** Stores only `{ product, quantity }` — never stores prices. Quantities are validated as whole integers `>= 1` and `<= product.stock`.
- **Safe Atomic Checkout (`POST /api/checkout`):**
  - Ignores any prices or totals sent by the client.
  - Enforces `Idempotency-Key` atomically via a unique compound index on `{ user, key }` (`IdempotencyRecord`), preventing duplicate orders or double stock deductions even on simultaneous double-clicks or network retries.
  - Deducts stock using atomic conditional database updates (`stock: { $gte: quantity }` with `$inc: { stock: -quantity }`) and rolls back all already-decremented items if any item lacks stock (all-or-nothing).
  - Empties the customer's cart on success.
- **Orders & Exactly-Once Cancellation:**
  - `GET /api/orders` returns only the signed-in user's orders.
  - `GET /api/orders/:id` enforces owner-only or Admin access (`403` otherwise).
  - `POST /api/orders/:id/cancel` atomically flips status from `'placed'` to `'cancelled'` and restores stock **exactly once**, even under concurrent duplicate requests.
- **React Frontend (`client/`):** Product list with "Add to cart", Admin product creation/stock controls, Cart page with personal shipping rules, double-click safe Checkout button that reuses the same `Idempotency-Key` on retry (plus a "Test Repeated Checkout" button), and Orders page.

---

## Prerequisites
- Node.js v18+ (tested on Node v24)
- MongoDB (local MongoDB / MongoDB Atlas, **or** built-in `USE_MEMORY_DB=true` mode using `mongodb-memory-server`)

---

## Installation & Execution

### 1. Backend (`server/`)
```bash
cd server
npm install
cp .env.example .env
```
Edit `server/.env`:
- For local MongoDB or Atlas, set `MONGO_URI` and `USE_MEMORY_DB=false`.
- To run immediately without a local MongoDB service, set `USE_MEMORY_DB=true`.

Start the backend API (runs on `http://localhost:5000` and auto-seeds demo users & products):
```bash
npm start
```

### 2. Frontend (`client/`)
Open a second terminal:
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### Demo Accounts (Auto-Seeded)
| Role | Email | Password |
| :--- | :--- | :--- |
| Customer | `kishwarshahzadi05@gmail.com` | `Customer123!` |
| Admin | `admin@cartcraft.com` | `Admin123!` |
| Customer 2 | `customer2@cartcraft.com` | `Customer123!` |

---

## Running the Automated Test Suite
The test script starts an isolated in-memory MongoDB server and verifies:
1. Role enforcement (Admin vs Customer)
2. Sending the **same `Idempotency-Key` twice concurrently + retrying** (returns same Order ID, deducts stock once, ignores tampered `price: 1` payload, empties cart)
3. Free shipping at subtotal `>= 1474` and flat shipping `524` below `1474`
4. All-or-nothing atomic rollback when one cart item lacks stock
5. Owner-only / Admin access on `GET /api/orders/:id`
6. Concurrent + repeated `POST /api/orders/:id/cancel` restoring stock **exactly once**

Run:
```bash
cd server
npm run test:checkout
```
