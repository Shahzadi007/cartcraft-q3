import { useState } from 'react';
import { apiRequest } from '../api';

export default function AuthForm({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Customer');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, email, password, role };
      const { data } = await apiRequest(endpoint, { method: 'POST', body: payload });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail, demoPassword) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError('');
  };

  return (
    <div className="auth-wrapper">
      <div className="card auth-card">
        <h2>{mode === 'login' ? 'Sign in to CartCraft' : 'Create CartCraft Account'}</h2>
        <p className="muted">
          Safe MERN Shopping Cart &amp; Atomic Checkout (Roll No: HM-2025-1024-474)
        </p>

        <div className="tab-switch">
          <button
            type="button"
            className={mode === 'login' ? 'btn btn-primary' : 'btn btn-ghost'}
            onClick={() => setMode('login')}
          >
            Login
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'btn btn-primary' : 'btn btn-ghost'}
            onClick={() => setMode('register')}
          >
            Register
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit} className="form-grid">
          {mode === 'register' && (
            <label>
              Full Name
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Kishwar Shahzadi"
              />
            </label>
          )}

          <label>
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>

          <label>
            Password
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
            />
          </label>

          {mode === 'register' && (
            <label>
              Account Role
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="Customer">Customer</option>
                <option value="Admin">Admin</option>
              </select>
            </label>
          )}

          <button type="submit" className="btn btn-primary full-width" disabled={loading}>
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Register'}
          </button>
        </form>

        <div className="demo-box">
          <div className="demo-title">Quick Demo Credentials:</div>
          <div className="demo-actions">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => fillDemo('kishwarshahzadi05@gmail.com', 'Customer123!')}
            >
              Fill Customer (Kishwar)
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => fillDemo('admin@cartcraft.com', 'Admin123!')}
            >
              Fill Admin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
