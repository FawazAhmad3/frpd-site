import { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./admin.css";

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

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Please enter your email address and password.");
      return;
    }

    setLoading(true);

    try {
      // Obtain a session-bound CSRF token.
      const csrfResponse = await fetch("/api/auth/csrf.php", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      const csrfData = await csrfResponse.json();

      if (!csrfResponse.ok || !csrfData.success || !csrfData.csrf_token) {
        throw new Error(
          "Unable to initialize secure login. Please refresh and try again.",
        );
      }

      // Authenticate using the existing PHP API.
      const loginResponse = await fetch("/api/auth/login.php", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfData.csrf_token,
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const loginData: LoginResponse = await loginResponse.json();

      if (!loginResponse.ok || !loginData.success || !loginData.user) {
        throw new Error(
          loginData.message || "Login failed. Please check your credentials.",
        );
      }

      if (loginData.user.role !== "Super Administrator") {
        throw new Error(
          "Your account does not have Super Administrator access.",
        );
      }

      // Session credentials are not stored in localStorage.
      navigate("/admin/dashboard", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="admin-login-page">
      <section className="admin-login-card">
        {/* FRPD Branding */}
        <div className="admin-login-brand">
          <img
            className="admin-login-logo-image"
            src="/assets/icons/frpd-logo.webp"
            alt="FRPD — Firm of Research, Policy and Development"
          />
        </div>

        {/* Welcome Heading */}
        <div className="admin-login-heading">
          <span className="admin-login-label">ADMINISTRATION PORTAL</span>

          <h1>Welcome Back</h1>

          <p>Sign in to manage the FRPD website and its resources.</p>
        </div>

        {/* Login Form */}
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

          {/* Password with visibility control */}
          <div className="admin-password-wrapper">
            <input
              id="admin-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />

            <button
              type="button"
              className="admin-password-toggle"
              onClick={() => setShowPassword((previous) => !previous)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              {showPassword ? (
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" />
                  <path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.1-2.2 3.1M6.2 6.2C3.9 7.6 2.7 9.7 2.5 12c.7 1.8 2.4 4.2 5.3 5.7A10.7 10.7 0 0012 19c1.3 0 2.5-.3 3.5-.8" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>

          {/* Error Message */}
          {error && (
            <div className="admin-login-error" role="alert">
              {error}
            </div>
          )}

          {/* Login Button */}
          <button
            type="submit"
            className="admin-login-submit"
            disabled={loading}
          >
            {loading ? "Authenticating..." : "Sign In to FRPD CMS"}
          </button>
        </form>

        {/* Footer */}
        <div className="admin-login-footer">
          <span>Secure Administrator Access</span>
          <span>FRPD © 2026</span>
        </div>
      </section>
    </main>
  );
}
