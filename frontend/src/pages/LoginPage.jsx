import { syncAccountLanguage, t } from "../i18n/language";
import LanguagePicker from "../components/LanguagePicker";
import { useState } from "react";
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

    async function handleLogin(event) {
        try {
            event.preventDefault();

            const data = await login(email, password);



            if (data.token) {
                localStorage.setItem('authToken', data.token);
                await syncAccountLanguage().catch(() => {});
                localStorage.setItem('firstName', data.firstName);
                localStorage.setItem('lastName', data.lastName);
                console.log("Token saved");
                navigate("/journeys");
            }
        } catch (error) {
            console.log(error);
            alert(t("Your email or password is not correct! Please try again."))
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
                    <button className="btn-primary auth-submit" type='submit'>{t("Login")}</button>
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