import { useEffect, useRef, useState } from 'react';
import {
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  ROLL_NUMBER_N,
  apiRequest,
  computeShipping,
  generateIdempotencyKey,
} from '../api';

export default function CartPage({
  cart,
  token,
  onCartUpdated,
  onCheckoutComplete,
  onNotify,
}) {
  // Active Idempotency-Key for the current checkout attempt.
  // Reused automatically on retries; rotated only after a successful checkout or cart edit.
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey());
  const [checkingOut, setCheckingOut] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [lastCheckout, setLastCheckout] = useState(null);
  const [replaying, setReplaying] = useState(false);

  // Ref guard prevents rapid double-clicks before React state re-renders
  const checkoutLockRef = useRef(false);

  const items = cart?.items || [];
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const shipping = computeShipping(subtotal);
  const total = subtotal + shipping;
  const remainingForFree = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);

  // Rotate key if the customer modifies cart contents
  const cartSignature = items.map((i) => `${i.productId}:${i.quantity}`).join('|');
  const prevSignatureRef = useRef(cartSignature);
  useEffect(() => {
    if (prevSignatureRef.current !== cartSignature) {
      prevSignatureRef.current = cartSignature;
      setIdempotencyKey(generateIdempotencyKey());
    }
  }, [cartSignature]);

  const handleUpdateQty = async (productId, nextQty) => {
    if (!Number.isInteger(nextQty) || nextQty < 1) return;
    setUpdatingId(productId);
    try {
      const { data } = await apiRequest(`/api/cart/items/${productId}`, {
        method: 'PATCH',
        token,
        body: { quantity: nextQty },
      });
      onCartUpdated(data);
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRemove = async (productId) => {
    setUpdatingId(productId);
    try {
      const { data } = await apiRequest(`/api/cart/items/${productId}`, {
        method: 'DELETE',
        token,
      });
      onCartUpdated(data);
      onNotify('info', 'Item removed from cart.');
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCheckout = async () => {
    // Double-click safe lock
    if (checkoutLockRef.current || checkingOut || items.length === 0) return;
    checkoutLockRef.current = true;
    setCheckingOut(true);

    const usedKey = idempotencyKey;
    try {
      const { data, replayedHeader } = await apiRequest('/api/checkout', {
        method: 'POST',
        token,
        headers: { 'Idempotency-Key': usedKey },
      });

      setLastCheckout({
        key: usedKey,
        order: data.order,
        replayed: Boolean(data.replayed || replayedHeader),
      });

      // Only rotate key after checkout succeeds; retries after errors reuse the exact same key
      setIdempotencyKey(generateIdempotencyKey());
      await onCheckoutComplete(data.order);
      onNotify(
        'success',
        `Order ${data.order._id} placed! Total: ${data.order.total} (Shipping: ${data.order.shipping}).`
      );
    } catch (err) {
      // Keep the SAME idempotencyKey so clicking Retry sends the exact same key
      onNotify('error', `${err.message} (Retrying will reuse key: ${usedKey})`);
    } finally {
      checkoutLockRef.current = false;
      setCheckingOut(false);
    }
  };

  const handleReplayLastKey = async () => {
    if (!lastCheckout || replaying) return;
    setReplaying(true);
    try {
      const { data, replayedHeader } = await apiRequest('/api/checkout', {
        method: 'POST',
        token,
        headers: { 'Idempotency-Key': lastCheckout.key },
      });
      setLastCheckout({
        key: lastCheckout.key,
        order: data.order,
        replayed: Boolean(data.replayed || replayedHeader),
      });
      onNotify(
        'info',
        `Idempotent replay confirmed! Same Order ID returned (${data.order._id}); stock was NOT reduced again.`
      );
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setReplaying(false);
    }
  };

  return (
    <div className="section">
      <div className="section-header">
        <div>
          <h2>Shopping Cart</h2>
          <p className="muted">
            Personal shipping rule (Roll No N = {ROLL_NUMBER_N}): Flat fee{' '}
            <strong>{FLAT_SHIPPING_FEE}</strong> — Free when subtotal is at least{' '}
            <strong>{FREE_SHIPPING_THRESHOLD}</strong>.
          </p>
        </div>
      </div>

      {lastCheckout && (
        <div className="card replay-banner">
          <div>
            <strong>
              {lastCheckout.replayed
                ? 'Idempotent Replay Returned Same Order'
                : 'Last Checkout Completed'}
            </strong>
            <div className="muted small">
              Order ID: <code>{lastCheckout.order._id}</code> | Key:{' '}
              <code>{lastCheckout.key}</code> | Total: <strong>{lastCheckout.order.total}</strong>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={replaying}
            onClick={handleReplayLastKey}
          >
            {replaying ? 'Replaying...' : 'Test Repeated Checkout (Same Key)'}
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="card empty-state">
          <p>Your cart is empty. Browse products and add items to get started.</p>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="card">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Unit Price (DB)</th>
                  <th>Quantity</th>
                  <th>Line Total</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.productId}>
                    <td>
                      <strong>{item.name}</strong>
                      <div className="muted small">Available stock: {item.stock}</div>
                    </td>
                    <td>{item.unitPrice}</td>
                    <td>
                      <div className="qty-controls">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={updatingId === item.productId || item.quantity <= 1}
                          onClick={() => handleUpdateQty(item.productId, item.quantity - 1)}
                        >
                          −
                        </button>
                        <span className="qty-value">{item.quantity}</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={updatingId === item.productId || item.quantity >= item.stock}
                          onClick={() => handleUpdateQty(item.productId, item.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td>
                      <strong>{item.lineTotal}</strong>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={updatingId === item.productId}
                        onClick={() => handleRemove(item.productId)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card summary-card">
            <h3>Order Summary</h3>
            <div className="summary-row">
              <span>Subtotal</span>
              <span>{subtotal}</span>
            </div>
            <div className="summary-row">
              <span>Shipping (50 + {ROLL_NUMBER_N})</span>
              <span>
                {shipping === 0 ? (
                  <span className="badge badge-ok">FREE (0)</span>
                ) : (
                  shipping
                )}
              </span>
            </div>
            <div className="summary-hint">
              {remainingForFree > 0 ? (
                <span>
                  Add <strong>{remainingForFree}</strong> more for free shipping (threshold:{' '}
                  {FREE_SHIPPING_THRESHOLD}).
                </span>
              ) : (
                <span>Free shipping unlocked (subtotal ≥ {FREE_SHIPPING_THRESHOLD})!</span>
              )}
            </div>
            <hr />
            <div className="summary-row summary-total">
              <span>Total</span>
              <span>{total}</span>
            </div>

            <div className="idem-box">
              <div className="small muted">Active Idempotency-Key (reused on retry):</div>
              <code className="idem-code">{idempotencyKey}</code>
            </div>

            <button
              type="button"
              className="btn btn-primary full-width"
              disabled={checkingOut || items.length === 0}
              onClick={handleCheckout}
            >
              {checkingOut ? 'Processing Checkout...' : `Checkout (${total})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
