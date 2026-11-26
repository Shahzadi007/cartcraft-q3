import { useCallback, useEffect, useState } from 'react';
import {
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  ROLL_NUMBER_N,
  apiRequest,
} from './api';
import AuthForm from './components/AuthForm';
import ProductList from './components/ProductList';
import CartPage from './components/CartPage';
import OrdersPage from './components/OrdersPage';

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('cc_token') || '');
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('cc_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState({ items: [], subtotal: 0, shipping: 0, total: 0 });
  const [orders, setOrders] = useState([]);
  const [notice, setNotice] = useState(null);

  const notify = useCallback((type, message) => {
    setNotice({ type, message, id: Date.now() });
  }, []);

  const loadProducts = useCallback(async () => {
    const { data } = await apiRequest('/api/products');
    setProducts(data.products || []);
  }, []);

  const loadCart = useCallback(async () => {
    if (!token) return;
    const { data } = await apiRequest('/api/cart', { token });
    setCart(data);
  }, [token]);

  const loadOrders = useCallback(async () => {
    if (!token) return;
    const { data } = await apiRequest('/api/orders', { token });
    setOrders(data.orders || []);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    Promise.all([loadProducts(), loadCart(), loadOrders()]).catch((err) => {
      if (err.status === 401) {
        localStorage.removeItem('cc_token');
        localStorage.removeItem('cc_user');
        setToken('');
        setUser(null);
      } else {
        notify('error', err.message);
      }
    });
  }, [token, loadProducts, loadCart, loadOrders, notify]);

  const handleAuthenticated = (nextToken, nextUser) => {
    localStorage.setItem('cc_token', nextToken);
    localStorage.setItem('cc_user', JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
    setTab('products');
    notify('success', `Welcome, ${nextUser.name} (${nextUser.role})`);
  };

  const handleLogout = () => {
    localStorage.removeItem('cc_token');
    localStorage.removeItem('cc_user');
    setToken('');
    setUser(null);
    setCart({ items: [], subtotal: 0, shipping: 0, total: 0 });
    setOrders([]);
    setNotice(null);
  };

  const handleAddToCart = async (productId, quantity) => {
    const { data } = await apiRequest('/api/cart/items', {
      method: 'POST',
      token,
      body: { productId, quantity },
    });
    setCart(data);
  };

  const handleCheckoutComplete = async () => {
    await Promise.all([loadCart(), loadProducts(), loadOrders()]);
  };

  const handleOrderCancelled = async () => {
    await Promise.all([loadOrders(), loadProducts(), loadCart()]);
  };

  const cartItemCount = (cart?.items || []).reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="app-shell">
      <header className="navbar">
        <div className="nav-brand">
          <span className="brand-logo">CartCraft</span>
          <span className="rule-pill">
            N={ROLL_NUMBER_N} · Shipping {FLAT_SHIPPING_FEE} · Free ≥ {FREE_SHIPPING_THRESHOLD}
          </span>
        </div>

        {user && (
          <nav className="nav-links">
            <button
              type="button"
              className={`nav-btn ${tab === 'products' ? 'active' : ''}`}
              onClick={() => setTab('products')}
            >
              Products
            </button>
            <button
              type="button"
              className={`nav-btn ${tab === 'cart' ? 'active' : ''}`}
              onClick={() => setTab('cart')}
            >
              Cart ({cartItemCount})
            </button>
            <button
              type="button"
              className={`nav-btn ${tab === 'orders' ? 'active' : ''}`}
              onClick={() => setTab('orders')}
            >
              Orders ({orders.length})
            </button>
          </nav>
        )}

        {user && (
          <div className="nav-user">
            <span className="user-pill">
              {user.name} · <strong>{user.role}</strong>
            </span>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
              Logout
            </button>
          </div>
        )}
      </header>

      <main className="container">
        {notice && (
          <div className={`alert alert-${notice.type}`}>
            <span>{notice.message}</span>
            <button
              type="button"
              className="alert-close"
              onClick={() => setNotice(null)}
              aria-label="Close message"
            >
              ×
            </button>
          </div>
        )}

        {!user ? (
          <AuthForm onAuthenticated={handleAuthenticated} />
        ) : (
          <>
            {tab === 'products' && (
              <ProductList
                products={products}
                user={user}
                token={token}
                onAddToCart={handleAddToCart}
                onProductsChanged={loadProducts}
                onNotify={notify}
              />
            )}
            {tab === 'cart' && (
              <CartPage
                cart={cart}
                token={token}
                onCartUpdated={setCart}
                onCheckoutComplete={handleCheckoutComplete}
                onNotify={notify}
              />
            )}
            {tab === 'orders' && (
              <OrdersPage
                orders={orders}
                token={token}
                onOrderCancelled={handleOrderCancelled}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
