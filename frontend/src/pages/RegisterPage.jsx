import usePendingAction from "../hooks/usePendingAction";
import { countryName } from "../i18n/language";
import { t } from "../i18n/language";
import LanguagePicker from "../components/LanguagePicker";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { register } from "../services/authService";
import { Link } from "react-router-dom";
import { MdOutlineMailOutline } from "react-icons/md";
import { TbLockPassword } from "react-icons/tb";
import { IoPersonOutline } from "react-icons/io5";
import { FaRegEye } from "react-icons/fa";
import { PiEyeClosedDuotone } from "react-icons/pi";
import "../styles/RegisterPage.css";

function RegisterPage() {
    const request = usePendingAction();
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [preferredCurrency, setPreferredCurrency] = useState("USD");
    const navigate = useNavigate();
    const [showPassword, setShowPassword] = useState(false);
    const [registerError, setRegisterError] = useState("");

    async function handleRegister(event) {
        event.preventDefault();
        setRegisterError("");
        if (password.length < 12 || !password.trim()) {
            setRegisterError(t("Use at least 12 characters for your password."));
            return;
        }
        if (new TextEncoder().encode(password).length > 72) {
            setRegisterError(t("Your password is too long. Try a shorter one."));
            return;
        }

        if (!request.start()) return;
        try {
            await register(firstName, lastName, email, password, preferredCurrency);
            alert(t("✨ Registration successful! Welcome to Journey Ledger!"));
            navigate("/login");
        } catch {
            setRegisterError(t("Could not register. Please check your details and try again."));
        } finally {
            request.finish();
        }
    }

    const countryCurrencies = {
        "Argentina": "ARS",
        "Australia": "AUD",
        "Austria": "EUR",
        "Belgium": "EUR",
        "Brazil": "BRL",
        "Canada": "CAD",
        "Chile": "CLP",
        "China": "CNY",
        "Colombia": "COP",
        "Czech Republic": "CZK",
        "Denmark": "DKK",
        "Egypt": "EGP",
        "Finland": "EUR",
        "France": "EUR",
        "Germany": "EUR",
        "Greece": "EUR",
        "Hungary": "HUF",
        "Iceland": "ISK",
        "India": "INR",
        "Indonesia": "IDR",
        "Ireland": "EUR",
        "Italy": "EUR",
        "Japan": "JPY",
        "Malaysia": "MYR",
        "Maldives": "MVR",
        "Mexico": "MXN",
        "Morocco": "MAD",
        "New Zealand": "NZD",
        "Norway": "NOK",
        "Philippines": "PHP",
        "Portugal": "EUR",
        "Qatar": "QAR",
        "Russia": "RUB",
        "Saudi Arabia": "SAR",
        "Singapore": "SGD",
        "South Africa": "ZAR",
        "South Korea": "KRW",
        "Spain": "EUR",
        "Sweden": "SEK",
        "Switzerland": "CHF",
        "Taiwan": "TWD",
        "Thailand": "THB",
        "Turkey": "TRY",
        "United Arab Emirates": "AED",
        "United Kingdom": "GBP",
        "United States": "USD",
        "Vietnam": "VND"
    };

  return (
    <div className="auth-page">
        <div className="auth-logo-nav">
            <div className="auth-logo">
                <img src="/logo/logo.png" alt={t("Journey Ledger Logo")} className="logo-img" />
                <p>Journey Ledger</p>
            </div>
        </div>
        <div className="auth-card-register"> 
            <h2 className="auth-title">{t("Register")}</h2>
            <LanguagePicker />
                <form className="auth-form auth-form-grid" onSubmit={handleRegister}>
                <div className="auth-form-group">
                    <label >{t("First Name")}</label>
                    <div className="input-form-group">
                        <span className="input-icon"><IoPersonOutline /></span>
                        <input value={firstName} onChange={(e) => setFirstName(e.target.value)} type='text' required placeholder={t("Enter your first name")}/>
                    </div>
                </div>

                <div className="auth-form-group">
                    <label >{t("Last Name")}</label>
                    <div className="input-form-group input-form-group-register">
                        <span className="input-icon"><IoPersonOutline /></span>
                        <input value={lastName} onChange={(e) => setLastName(e.target.value)} type='text' required placeholder={t("Enter your last name")}/>
                    </div>
                </div>

                <div className="auth-form-group full-width">
                    <label >{t("Email")}</label>
                    <div className="input-form-group">
                        <span className="input-icon"><MdOutlineMailOutline /></span>
                        <input value={email} onChange={(e) => setEmail(e.target.value)} type='email' required placeholder={t("Enter your email")}/>
                    </div>
                </div>

                <div className="auth-form-group">
                    <label htmlFor="register-password">{t("Password")}</label>
                    <div className="input-form-group">
                        <div className="input-icon"><TbLockPassword /></div>
                        <input 
                            id="register-password"
                            autoComplete="new-password"
                            aria-describedby="register-password-hint"
                            minLength={12}
                            maxLength={72}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)} 
                            type={showPassword ? 'text' : 'password'} 
                            required
                            placeholder={t("Enter your password")}/>
                        <div className="eye-icon" onClick={() => setShowPassword(!showPassword)}>
                            {showPassword ? <PiEyeClosedDuotone /> : <FaRegEye />}
                        </div>
                    </div>
                    <small id="register-password-hint">{t("Use at least 12 characters.")}</small>
                </div>

                <div className="auth-form-group">
                    <label >{t("Preferred Currency")}</label>
                    <select value={preferredCurrency} onChange={(e) => setPreferredCurrency(e.target.value)} >
                        {Object.entries(countryCurrencies).map(([country, code]) => 
                            <option key={country} value={code} > {countryName(country)} {code}</option>
                        )}
                    </select>
                </div>

                {registerError && <p className="auth-form-group full-width" role="alert">{registerError}</p>}
                <button className="btn-primary auth-submit" type='submit' disabled={request.pending !== null} aria-busy={request.pending !== null} data-pending={request.pending !== null}>{t("Register")}</button>

            </form>
            <div className="auth-footer">{t("Already have an account?")}{" "}<Link className="custom-link" to="/login">{t("Login")}</Link>
            </div>

        </div>
    </div>
    
  )
}

export default RegisterPage;