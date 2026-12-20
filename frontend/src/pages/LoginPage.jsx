import { syncAccountLanguage, t } from "../i18n/language";
import LanguagePicker from "../components/LanguagePicker";
import { useRef, useState } from "react";
import { login } from "../services/authService";
import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { MdOutlineMailOutline } from "react-icons/md";
import { TbLockPassword } from "react-icons/tb";
import { FaRegEye } from "react-icons/fa";
import { PiEyeClosedDuotone } from "react-icons/pi";

import "../styles/Auth.css";
import "../styles/LoginPage.css";





function LoginPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const navigate = useNavigate();
    const [showPassword, setShowPassword] = useState(false);

    const [isSigningIn, setIsSigningIn] = useState(false);
    const [loginError, setLoginError] = useState("");
    const loginInFlight = useRef(false);

    async function handleLogin(event) {
        event.preventDefault();
        if (loginInFlight.current) return;

        loginInFlight.current = true;
        setIsSigningIn(true);
        setLoginError("");
        try {
            const data = await login(email, password);
            if (!data?.token) throw new Error("Missing login token");

            localStorage.setItem("authToken", data.token);
            localStorage.setItem("firstName", data.firstName);
            localStorage.setItem("lastName", data.lastName);
            void syncAccountLanguage().catch(() => {});
            navigate("/journeys");
        } catch (error) {
            const message = error.name === "TimeoutError"
                ? "Sign-in timed out. Please try again."
                : error.status === 401
                    ? "Your email or password is not correct! Please try again."
                    : "Unable to complete the request. Please try again.";
            setLoginError(message);
            loginInFlight.current = false;
            setIsSigningIn(false);
        }
    }

    return (
        <div className="auth-page">
            <div className="auth-logo-nav">
                <div className="auth-logo">
                    <img src="/logo/logo.png" alt={t("Journey Ledger Logo")} className="logo-img" />
                    <p>Journey Ledger</p>
                </div>
            </div>
            
            <div className="auth-card">
                <div className="greeting-nav">
                    <p className="greeting">{t("WELCOME BACK!")}</p>
                </div>
                <h2 className="auth-title">{t("Login")}</h2>

                <form className="auth-form" onSubmit={handleLogin}>
                    <div className="auth-form-group">
                        <label>{t("Email address")}</label>
                        <div className="input-form-group">
                            <span className="input-icon"><MdOutlineMailOutline /></span>
                            <input value={email} onChange={(e) => setEmail(e.target.value)} type='email' required placeholder={t("Enter email")}/>
                        </div>
                    </div>

                    <div className="auth-form-group">
                        <label>{t("Password")}</label>
                        <div className="input-form-group">
                            <div className="input-icon"><TbLockPassword /></div>
                            <input 
                                value={password} 
                                onChange={(e) => setPassword(e.target.value)} 
                                type={showPassword ? 'text' : 'password'} 
                                required 
                                placeholder={t("Enter password")}/>
                            <div className="eye-icon" onClick={() => setShowPassword(!showPassword)}>
                                {showPassword ? <PiEyeClosedDuotone /> : <FaRegEye />}
                            </div>
                        </div>
                    </div>

                    <div className="auth-login-language"><LanguagePicker /></div>
                    {loginError && <p className="login-error" role="alert">{t(loginError)}</p>}
                    <button
                        className="btn-primary auth-submit login-submit"
                        type="submit"
                        disabled={isSigningIn}
                        aria-busy={isSigningIn}
                    >
                        {isSigningIn && <span className="login-spinner" aria-hidden="true" />}
                        {t(isSigningIn ? "Signing in…" : "Login")}
                    </button>
                    <span className="login-status" role="status">
                        {isSigningIn ? t("Signing in…") : ""}
                    </span>
                </form>
                
                <div className="auth-footer">
                    <div className="auth-register">{t("Don't have an account?")}{" "}{" "}
                        <Link className="custom-link" to="/register">{t("Register")}</Link>
                    </div>


                    <div className="auth-reset-password">{t("Forgot your password?")}{" "}{" "}
                        <Link className="custom-link" to="/forgot-password">{t("Reset Password")}</Link>
                    </div>
                </div>
            </div>
        </div>

    );
}

export default LoginPage;