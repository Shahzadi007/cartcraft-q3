import { useState } from 'react';
import { apiRequest } from '../api';

export default function ProductList({
  products,
  user,
  token,
  onAddToCart,
  onProductsChanged,
  onNotify,
}) {
  const [quantities, setQuantities] = useState({});
  const [busyProductId, setBusyProductId] = useState(null);

  // Admin create-product state
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newStock, setNewStock] = useState('');
  const [creating, setCreating] = useState(false);

  // Admin quick stock update state
  const [stockDrafts, setStockDrafts] = useState({});

  const getQty = (id) => quantities[id] ?? 1;

  const handleAdd = async (product) => {
    const qty = Number(getQty(product._id));
    if (!Number.isInteger(qty) || qty < 1) {
      onNotify('error', 'Quantity must be a whole number of 1 or more.');
      return;
    }
    setBusyProductId(product._id);
    try {
      await onAddToCart(product._id, qty);
      onNotify('success', `Added ${qty} × ${product.name} to cart.`);
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setBusyProductId(null);
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest('/api/products', {
        method: 'POST',
        token,
        body: {
          name: newName.trim(),
          price: Number.parseInt(newPrice, 10),
          stock: Number.parseInt(newStock, 10),
        },
      });
      setNewName('');
      setNewPrice('');
      setNewStock('');
      await onProductsChanged();
      onNotify('success', 'Product created successfully.');
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateStock = async (product) => {
    const draft = stockDrafts[product._id];
    const parsedStock = Number.parseInt(draft, 10);
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      onNotify('error', 'Stock must be a whole integer of 0 or more.');
      return;
    }
    try {
      await apiRequest(`/api/products/${product._id}`, {
        method: 'PATCH',
        token,
        body: { stock: parsedStock },
      });
      await onProductsChanged();
      onNotify('success', `Updated stock for ${product.name} to ${parsedStock}.`);
    } catch (err) {
      onNotify('error', err.message);
    }
  };

  return (
    <div className="section">
      <div className="section-header">
        <div>
          <h2>Products</h2>
          <p className="muted">
            All prices are read live from MongoDB. Quantities are validated against available stock.
          </p>
        </div>
      </div>

      {user?.role === 'Admin' && (
        <div className="card admin-panel">
          <h3>Admin — Create New Product</h3>
          <form onSubmit={handleCreateProduct} className="admin-form">
            <input
              type="text"
              required
              placeholder="Product name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              type="number"
              required
              min={1}
              step={1}
              placeholder="Price (whole units)"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
            />
            <input
              type="number"
              required
              min={0}
              step={1}
              placeholder="Stock (whole units)"
              value={newStock}
              onChange={(e) => setNewStock(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Product'}
            </button>
          </form>
        </div>
      )}

      <div className="product-grid">
        {products.map((p) => {
          const outOfStock = p.stock <= 0;
          return (
            <div key={p._id} className="card product-card">
              <div className="product-top">
                <h3>{p.name}</h3>
                <span className={`badge ${outOfStock ? 'badge-danger' : p.stock <= 2 ? 'badge-warn' : 'badge-ok'}`}>
                  {outOfStock ? 'Out of stock' : `Stock: ${p.stock}`}
                </span>
              </div>

              <div className="product-price">{p.price} units</div>

              <div className="product-actions">
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, p.stock)}
                  step={1}
                  disabled={outOfStock}
                  value={getQty(p._id)}
                  onChange={(e) =>
                    setQuantities((prev) => ({
                      ...prev,
                      [p._id]: Math.max(1, Number.parseInt(e.target.value || '1', 10)),
                    }))
                  }
                  className="qty-input"
                  aria-label={`Quantity for ${p.name}`}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={outOfStock || busyProductId === p._id}
                  onClick={() => handleAdd(p)}
                >
                  {busyProductId === p._id ? 'Adding...' : 'Add to cart'}
                </button>
              </div>

              {user?.role === 'Admin' && (
                <div className="admin-stock-row">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder="New stock"
                    value={stockDrafts[p._id] ?? p.stock}
                    onChange={(e) =>
                      setStockDrafts((prev) => ({ ...prev, [p._id]: e.target.value }))
                    }
                    className="qty-input"
                  />
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => handleUpdateStock(p)}
                  >
                    Set Stock
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
