import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaRegEye } from "react-icons/fa";
import { PiEyeClosedDuotone } from "react-icons/pi";
import { TbLockPassword } from "react-icons/tb";
import { submitPasswordReset } from "../services/authService";
import "../styles/Auth.css";

function ResetPasswordField({ id, label, minLength, value, onChange }) {
    const [visible, setVisible] = useState(false);

    return (
        <div className="auth-form-group">
            <label htmlFor={id}>{label}</label>
            <div className="input-form-group reset-password-input">
                <span className="input-icon" aria-hidden="true"><TbLockPassword /></span>
                <input id={id} type={visible ? "text" : "password"} autoComplete="new-password"
                    minLength={minLength} maxLength={72} value={value}
                    onChange={(event) => onChange(event.target.value)} required />
                <button type="button" className="eye-icon password-visibility-button"
                    aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
                    onClick={() => setVisible((current) => !current)}>
                    {visible ? <PiEyeClosedDuotone aria-hidden="true" /> : <FaRegEye aria-hidden="true" />}
                </button>
            </div>
        </div>
    );
}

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
                        {reset ? (
                            <>
                                <ResetPasswordField id="reset-value" label="New password"
                                    minLength={12} value={value} onChange={setValue} />
                                <ResetPasswordField id="reset-confirmation" label="Confirm new password"
                                    value={confirmation} onChange={setConfirmation} />
                            </>
                        ) : (
                            <div className="auth-form-group">
                                <label htmlFor="reset-value">Email address</label>
                                <div className="input-form-group">
                                    <input id="reset-value" type="email" autoComplete="email" maxLength={100}
                                        value={value} onChange={(event) => setValue(event.target.value)} required />
                                </div>
                            </div>
                        )}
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
