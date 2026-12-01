import { useState } from "react";
import {
  disableTwoFactor,
  verifyTwoFactorSetup,
} from "../../api/userApi.js";

export default function TwoFactorModal({
  mode,
  setup,
  onClose,
  onComplete,
}) {
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isSetup = mode === "setup";

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (isSetup) {
        await verifyTwoFactorSetup(code);
      } else {
        await disableTwoFactor(code);
      }
      onComplete(isSetup);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          `Could not ${isSetup ? "enable" : "disable"} two-factor authentication`,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="two-factor-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="two-factor-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="two-factor-modal-title"
      >
        <header>
          <div>
            <h2 id="two-factor-modal-title">
              {isSetup ? "Set up two-factor authentication" : "Disable two-factor authentication"}
            </h2>
            <p>
              {isSetup
                ? "Scan this QR code with Google Authenticator or Microsoft Authenticator."
                : "Enter a current authenticator code to confirm."}
            </p>
          </div>
          <button
            type="button"
            className="two-factor-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            ×
          </button>
        </header>
        {isSetup && setup && (
          <div className="two-factor-qr">
            <img src={setup.qrCode} alt="Authenticator setup QR code" />
            <p>
              Can’t scan it? Enter this setup key in your authenticator app:
            </p>
            <code>{setup.secret}</code>
          </div>
        )}
        <form onSubmit={submit}>
          <label>
            {isSetup ? "Authenticator code" : "Current authenticator code"}
            <input
              autoComplete="one-time-code"
              autoFocus
              inputMode="numeric"
              maxLength={6}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
              pattern="[0-9]{6}"
              required
              value={code}
            />
          </label>
          {error && <p className="two-factor-error" role="alert">{error}</p>}
          <div className="two-factor-actions">
            <button type="button" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" disabled={saving || code.length !== 6}>
              {saving
                ? "Verifying..."
                : isSetup
                  ? "Enable 2FA"
                  : "Disable 2FA"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
