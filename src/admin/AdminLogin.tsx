import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './admin.css';

interface LoginResponse {
  success: boolean;
  message?: string;
  user?: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
  csrf_token?: string;
}

export default function AdminLogin() {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }

    setLoading(true);

    try {
      // Obtain a session-bound CSRF token.
      const csrfResponse = await fetch('/api/auth/csrf.php', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });

      const csrfData = await csrfResponse.json();

      if (!csrfResponse.ok || !csrfData.success || !csrfData.csrf_token) {
        throw new Error('Unable to initialize secure login. Please refresh and try again.');
      }

      // Authenticate using the existing PHP API.
      const loginResponse = await fetch('/api/auth/login.php', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfData.csrf_token,
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const loginData: LoginResponse = await loginResponse.json();

      if (!loginResponse.ok || !loginData.success || !loginData.user) {
        throw new Error(loginData.message || 'Login failed. Please check your credentials.');
      }

      if (loginData.user.role !== 'Super Administrator') {
        throw new Error('Your account does not have Super Administrator access.');
      }

      // Do not store the password or session credentials in localStorage.
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="admin-login-page">
      <section className="admin-login-card">
        <div className="admin-login-brand">
          <img
            className="admin-login-logo-image"
            src="/assets/icons/frpd-logo.webp"
            alt="FRPD — Firm of Research, Policy and Development"
          />
        </div>

        <div className="admin-login-heading">
          <span className="admin-login-label">ADMINISTRATION PORTAL</span>
          <h1>Welcome Back</h1>
          <p>Sign in to manage the FRPD website and its resources.</p>
        </div>

        <form onSubmit={handleLogin} className="admin-login-form">
          <label htmlFor="admin-email">Email Address</label>
          <input
            id="admin-email"
            type="email"
            autoComplete="username"
            placeholder="Enter your administrator email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />

          {error && (
            <div className="admin-login-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading}>
            {loading ? 'Authenticating...' : 'Sign In to FRPD CMS'}
          </button>
        </form>

        <div className="admin-login-footer">
          <span>Secure Administrator Access</span>
          <span>FRPD © 2026</span>
        </div>
      </section>
    </main>
  );
}
