import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { submitPasswordReset } from "../services/authService";
import "../styles/Auth.css";

export default function PasswordResetPage({ reset = false }) {
    const [token, setToken] = useState(() => reset ? window.location.hash.slice(1) : "");
    const [value, setValue] = useState("");
    const [confirmation, setConfirmation] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const validToken = /^[A-Za-z0-9_-]{43}$/.test(token);
    const title = reset ? "Reset password" : "Forgot password";

    useEffect(() => {
        if (reset && window.location.hash) {
            window.history.replaceState(window.history.state, "", window.location.pathname);
        }
    }, [reset]);

    async function submit(event) {
        event.preventDefault();
        setError("");
        if (reset && (value !== confirmation || !value.trim() || new TextEncoder().encode(value).length > 72)) {
            setError(value !== confirmation ? "Passwords must match." : "Use a password with 12 characters or more and at most 72 UTF-8 bytes.");
            return;
        }

        setBusy(true);
        try {
            const result = await submitPasswordReset(
                reset ? "reset-password" : "forgot-password",
                reset ? { token, password: value } : { email: value.trim() }
            );
            if (reset) {
                localStorage.removeItem("authToken");
                localStorage.removeItem("firstName");
                localStorage.removeItem("lastName");
                setToken("");
            }
            setValue("");
            setConfirmation("");
            setMessage(result.message);
        } catch (failure) {
            setError(failure.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="auth-page">
            <div className="auth-logo-nav">
                <div className="auth-logo">
                    <img src="/logo/logo.png" alt="" className="logo-img" />
                    <p>Journey Ledger</p>
                </div>
            </div>
            <div className="auth-card">
                <h2 className="auth-title">{title}</h2>
                {message ? <p role="status">{message}</p> : reset && !validToken ? (
                    <p role="alert">Open the link from your email or <Link to="/forgot-password">request a new link</Link>.</p>
                ) : (
                    <form className="auth-form" onSubmit={submit}>
                        <div className="auth-form-group">
                            <label htmlFor="reset-value">{reset ? "New password" : "Email address"}</label>
                            <div className="input-form-group">
                                <input id="reset-value" type={reset ? "password" : "email"}
                                    autoComplete={reset ? "new-password" : "email"}
                                    minLength={reset ? 12 : undefined} maxLength={reset ? 72 : 100}
                                    value={value} onChange={(event) => setValue(event.target.value)} required />
                            </div>
                        </div>
                        {reset && <div className="auth-form-group">
                            <label htmlFor="reset-confirmation">Confirm new password</label>
                            <div className="input-form-group">
                                <input id="reset-confirmation" type="password" autoComplete="new-password"
                                    maxLength={72} value={confirmation}
                                    onChange={(event) => setConfirmation(event.target.value)} required />
                            </div>
                        </div>}
                        {error && <p role="alert">{error}</p>}
                        <button className="btn-primary auth-submit" type="submit" disabled={busy}>
                            {busy ? "Please wait…" : reset ? "Update password" : "Send reset link"}
                        </button>
                    </form>
                )}
                <div className="auth-footer"><Link className="custom-link" to="/login">Back to login</Link></div>
            </div>
        </div>
    );
}
