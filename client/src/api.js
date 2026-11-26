const API_BASE = import.meta.env.VITE_API_URL || '';

// Personal rules for Roll No HM-2025-1024-474 (N = 474)
export const ROLL_NUMBER_N = 474;
export const FLAT_SHIPPING_FEE = 50 + ROLL_NUMBER_N;         // 524
export const FREE_SHIPPING_THRESHOLD = 1000 + ROLL_NUMBER_N; // 1474

export function computeShipping(subtotal) {
  if (!subtotal || subtotal <= 0) return 0;
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;
}

export function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cc-${crypto.randomUUID()}`;
  }
  return `cc-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function apiRequest(path, { method = 'GET', token, headers = {}, body } = {}) {
  const reqHeaders = {
    'Content-Type': 'application/json',
    ...headers,
  };
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return {
    status: response.status,
    replayedHeader: response.headers.get('X-Idempotent-Replay') === 'true',
    data,
  };
}
