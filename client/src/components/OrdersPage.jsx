import { useState } from 'react';
import { apiRequest } from '../api';

export default function OrdersPage({ orders, token, onOrderCancelled, onNotify }) {
  const [cancellingId, setCancellingId] = useState(null);

  const handleCancel = async (orderId) => {
    if (cancellingId) return;
    setCancellingId(orderId);
    try {
      const { data } = await apiRequest(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        token,
      });
      await onOrderCancelled();
      onNotify('success', data.message);
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="section">
      <div className="section-header">
        <div>
          <h2>My Orders</h2>
          <p className="muted">
            Showing only your orders. Cancelling an order restores stock atomically and exactly once.
          </p>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="card empty-state">
          <p>You have not placed any orders yet.</p>
        </div>
      ) : (
        <div className="orders-list">
          {orders.map((order) => (
            <div key={order._id} className="card order-card">
              <div className="order-header">
                <div>
                  <div className="order-id">
                    Order <code>{order._id}</code>
                  </div>
                  <div className="muted small">
                    Placed: {new Date(order.createdAt).toLocaleString()} | Key:{' '}
                    <code>{order.idempotencyKey}</code>
                  </div>
                </div>
                <div className="order-header-right">
                  <span
                    className={`badge ${
                      order.status === 'placed' ? 'badge-ok' : 'badge-danger'
                    }`}
                  >
                    {order.status.toUpperCase()}
                  </span>
                  {order.status === 'placed' && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={cancellingId === order._id}
                      onClick={() => handleCancel(order._id)}
                    >
                      {cancellingId === order._id ? 'Cancelling...' : 'Cancel Order'}
                    </button>
                  )}
                </div>
              </div>

              <table className="table compact">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Unit Price</th>
                    <th>Qty</th>
                    <th>Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((it, idx) => (
                    <tr key={`${order._id}-${it.product}-${idx}`}>
                      <td>{it.name}</td>
                      <td>{it.unitPrice}</td>
                      <td>{it.quantity}</td>
                      <td>{it.lineTotal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="order-totals">
                <span>
                  Subtotal: <strong>{order.subtotal}</strong>
                </span>
                <span>
                  Shipping: <strong>{order.shipping}</strong>
                </span>
                <span>
                  Total: <strong>{order.total}</strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
