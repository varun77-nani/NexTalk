import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import GoogleAuthButton from "../components/common/GoogleAuthButton.jsx";
import { cancelLoginTwoFactor } from "../api/authApi.js";
import { useAuth } from "../hooks/useAuth.js";

export default function Login() {
  const {
    login,
    googleLogin,
    verifyLoginTwoFactor,
    user,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [challengePending, setChallengePending] = useState(
    Boolean(location.state?.twoFactorPending),
  );
  const [verificationCode, setVerificationCode] = useState("");
  if (user) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const credentials = {
      email: form.get("email"),
      password: form.get("password"),
    };
    try {
      const result = await login(credentials);
      if (result.twoFactorRequired) {
        setChallengePending(true);
        setVerificationCode("");
      } else {
        navigate("/");
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await verifyLoginTwoFactor(verificationCode);
      navigate("/");
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          "Could not verify the authentication code",
      );
    } finally {
      setBusy(false);
    }
  }

  async function cancelVerification() {
    setBusy(true);
    setError("");
    try {
      await cancelLoginTwoFactor();
      setChallengePending(false);
      setVerificationCode("");
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          "Could not cancel verification",
      );
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setBusy(true);
    setError("");
    try {
      const result = await googleLogin();
      if (result.twoFactorRequired) {
        setChallengePending(true);
        setVerificationCode("");
      } else {
        navigate("/");
      }
    } catch (requestError) {
      if (
        !["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(
          requestError.code,
        )
      ) {
        setError(
          requestError.response?.data?.message ||
            requestError.message ||
            "Could not sign in with Google",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <form
        className="auth-card login-card"
        onSubmit={challengePending ? verifyCode : submit}
      >
        <div className="login-logo-lockup" role="img" aria-label="NexTalk">
          <svg
            className="login-logo-mark"
            viewBox="0 0 56 56"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id="login-logo-gradient"
                x1="0"
                y1="0"
                x2="1"
                y2="1"
              >
                <stop offset="0%" stopColor="#8d46ed" />
                <stop offset="100%" stopColor="#3859e9" />
              </linearGradient>
            </defs>
            <path
              d="M18 5h20a14 14 0 0 1 14 14v10a14 14 0 0 1-14 14H24l-11 8 2-12A14 14 0 0 1 4 26V19A14 14 0 0 1 18 5Z"
              fill="url(#login-logo-gradient)"
            />
            <path
              d="M17 31V18h4l13 14V18"
              fill="none"
              stroke="#fff"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="4"
            />
            <circle cx="23" cy="38" r="1.7" fill="#d9c8ff" />
            <circle cx="29" cy="38" r="1.7" fill="#d9c8ff" />
            <circle cx="35" cy="38" r="1.7" fill="#d9c8ff" />
          </svg>
          <span className="login-wordmark">
            Nex<span>Talk</span>
          </span>
        </div>
        {challengePending ? (
          <>
            <div className="login-heading">
              <h1>Verify your identity</h1>
              <p>Enter the 6-digit code from your authenticator app.</p>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <label>
              Authentication code
              <input
                autoComplete="one-time-code"
                autoFocus
                inputMode="numeric"
                maxLength={6}
                onChange={(event) =>
                  setVerificationCode(
                    event.target.value.replace(/\D/g, "").slice(0, 6),
                  )
                }
                pattern="[0-9]{6}"
                required
                value={verificationCode}
              />
            </label>
            <button disabled={busy || verificationCode.length !== 6}>
              {busy ? "Verifying..." : "Verify and sign in"}
            </button>
            <button
              className="auth-secondary-button"
              disabled={busy}
              onClick={cancelVerification}
              type="button"
            >
              Back to sign in
            </button>
          </>
        ) : (
          <>
            <div className="login-heading">
              <h1>Welcome back</h1>
              <p>Sign in to continue to NexTalk.</p>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <button disabled={busy}>
              {busy ? "Signing in..." : "Sign in"}
            </button>
            <div className="auth-divider">or</div>
            <GoogleAuthButton busy={busy} onClick={signInWithGoogle} />
            <p className="auth-foot">
              New to NexTalk? <Link to="/register">Create an account</Link>
            </p>
          </>
        )}
      </form>
      <span className="login-credit">
        Developed by <strong>Varun</strong>
      </span>
    </main>
  );
}
