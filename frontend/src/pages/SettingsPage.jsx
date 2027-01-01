import usePendingAction from "../hooks/usePendingAction";
import { getLanguage, t } from "../i18n/language";
import LanguagePicker from "../components/LanguagePicker";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FiChevronRight, FiDollarSign, FiGlobe, FiLock, FiMoon } from "react-icons/fi";
import AppLayout from "../components/AppLayout";
import { changePassword, savePreferredCurrency } from "../services/settingsService";
import { getCurrentUser } from "../services/userService";
import { getThemePreference, saveThemePreference, themeLabels } from "../utils/theme";
import "../styles/SettingsPage.css";
import { PiEyeClosedDuotone } from "react-icons/pi";
import { FaRegEye } from "react-icons/fa";
import { TbLockPassword } from "react-icons/tb";




function PasswordSettings() {
    const request = usePendingAction();
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();

        if (newPassword !== confirmPassword) {
            alert(t("❗ Warning: Passwords do not match! Please try again."));
            return;
        }

        if (!request.start()) return;
        try {
            await changePassword(currentPassword, newPassword);

            alert(t("🎉 Congratulations! Password changed successfully"));

            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
        } catch {
            alert(t("❌ Error: Failed to change password! Please try again."));
        } finally {
            request.finish();
        }
    }

    return (
        <section className="settings-card" aria-label={t("Change Password")}>
            <form
                className="settings-form"
                onSubmit={handleSubmit}
            >

                <div className="settings-row">
                    <label htmlFor="settings-current-password">{t("Current Password")}</label>

                    <div className="input-form-group">
                        <div className="input-icon"><TbLockPassword /></div>
                        <input
                            id="settings-current-password"
                            autoComplete="current-password"
                            type={showCurrentPassword ? 'text' : 'password'}
                            value={currentPassword}
                            onChange={(e) =>
                                setCurrentPassword(
                                    e.target.value
                                )
                            }
                            placeholder={t("Enter current password")}
                            required
                        />
                        <div className="eye-icon" onClick={() => setShowCurrentPassword(!showCurrentPassword)}>
                            {showCurrentPassword ? <PiEyeClosedDuotone /> : <FaRegEye />}
                        </div>
                    </div>

                </div>

                <div className="settings-row">
                    <label htmlFor="settings-new-password">{t("New Password")}</label>

                    <div className="input-form-group">
                        <div className="input-icon"><TbLockPassword /></div>
                        <input
                            id="settings-new-password"
                            autoComplete="new-password"
                            type={showNewPassword ? 'text' : 'password'}
                            value={newPassword}
                            onChange={(e) =>
                                setNewPassword(
                                    e.target.value
                                )
                            }
                            placeholder={t("Enter new password")}
                            required
                        />
                        <div className="eye-icon" onClick={() => setShowNewPassword(!showNewPassword)}>
                            {showNewPassword ? <PiEyeClosedDuotone /> : <FaRegEye />}
                        </div>
                    </div>
                </div>

                <div className="settings-row">
                    <label htmlFor="settings-confirm-password">{t("Confirm Password")}</label>

                    <div className="input-form-group">
                        <div className="input-icon"><TbLockPassword /></div>
                        <input
                            id="settings-confirm-password"
                            autoComplete="new-password"
                            type={showConfirmPassword ? 'text' : 'password'}
                            value={confirmPassword}
                            onChange={(e) =>
                                setConfirmPassword(
                                    e.target.value
                                )
                            }
                            placeholder={t("Enter confirm password")}
                            required
                        />
                        <div className="eye-icon" onClick={() => setShowConfirmPassword(!showConfirmPassword)}>
                            {showConfirmPassword ? <PiEyeClosedDuotone /> : <FaRegEye />}
                        </div>
                    </div>
                </div>

                <div className="settings-actions">
                    <button
                        className="btn-primary"
                        type="submit" disabled={request.pending !== null} aria-busy={request.pending !== null} data-pending={request.pending !== null}
                    >{t("Change Password")}</button>
                </div>

            </form>
        </section>
    );
}

const settings = {
    language: { label: "Language", Icon: FiGlobe },
    currency: { label: "Default Currency", Icon: FiDollarSign },
    appearance: { label: "Appearance", Icon: FiMoon },
    password: { label: "Change Password", Icon: FiLock },
};

const currencyCodes = [
    "AED", "ARS", "AUD", "BRL", "CAD", "CHF", "CLP", "CNY", "COP", "CZK",
    "DKK", "EGP", "EUR", "GBP", "HUF", "IDR", "INR", "ISK", "JPY", "KRW",
    "MAD", "MVR", "MXN", "MYR", "NOK", "NZD", "PEN", "PHP", "QAR", "RUB",
    "SAR", "SEK", "SGD", "THB", "TWD", "USD", "VND", "ZAR",
];

function CurrencySettings({ savedCurrency, onSaved }) {
    const [currency, setCurrency] = useState(savedCurrency);
    const [error, setError] = useState("");
    const request = usePendingAction();
    const busy = request.pending !== null;

    async function submit(event) {
        event.preventDefault();
        if (!request.start()) return;
        setError("");
        try {
            await savePreferredCurrency(currency);
            onSaved(currency);
        } catch {
            setError(t("Could not save default currency."));
        } finally {
            request.finish();
        }
    }

    return (
        <form className="settings-form" onSubmit={submit}>
            <p>{t("This currency is preselected when you create a journey. You can change it for each journey.")}</p>
            <label className="settings-row" htmlFor="settings-currency">
                {t("Default Currency")}
                <select id="settings-currency" value={currency} disabled={busy}
                    onChange={(event) => setCurrency(event.target.value)}>
                    {currencyCodes.map(code => <option key={code}>{code}</option>)}
                </select>
            </label>
            {error && <p className="settings-error" role="alert">{error}</p>}
            <div className="settings-actions">
                <button type="submit" className="btn-primary" disabled={busy || currency === savedCurrency}
                    data-pending={busy} aria-busy={busy}>{t("Save")}</button>
            </div>
        </form>
    );
}

export default function SettingsPage() {
    const [params, setParams] = useSearchParams();
    const selected = params.get("section");
    const section = Object.hasOwn(settings, selected) ? selected : null;
    const [theme, setTheme] = useState(getThemePreference);
    const [currency, setCurrency] = useState(null);
    const [currencyError, setCurrencyError] = useState(false);

    useEffect(() => {
        let active = true;
        getCurrentUser().then(user => {
            if (active) setCurrency(user.preferredCurrency || "USD");
        }).catch(() => {
            if (active) setCurrencyError(true);
        });
        return () => { active = false; };
    }, []);

    const values = {
        language: getLanguage() === "vi" ? "Tiếng Việt" : "English",
        currency,
        appearance: t(themeLabels[theme]),
    };

    function row(key) {
        const { label, Icon } = settings[key];
        return (
            <Link className="settings-menu-row" to={`?section=${key}`}>
                <span className={`settings-menu-icon settings-menu-icon--${key}`}><Icon aria-hidden="true" /></span>
                <span>{t(label)}</span>
                {values[key] && <span className="settings-menu-value">{values[key]}</span>}
                <FiChevronRight className="settings-menu-chevron" aria-hidden="true" />
            </Link>
        );
    }

    return (
        <AppLayout title={t(section ? settings[section].label : "Settings")} backTo={section ? "/settings" : undefined}>
            <div className="settings-layout">
                {section ? (
                    <>
                        {section === "password" ? <PasswordSettings /> : (
                            <section className={`settings-card settings-${section}`} aria-label={t(settings[section].label)}>
                                {section === "language" && <LanguagePicker />}
                                {section === "currency" && (currency
                                    ? <CurrencySettings savedCurrency={currency} onSaved={value => {
                                        setCurrency(value);
                                        setParams({}, { replace: true });
                                    }} />
                                    : <p role={currencyError ? "alert" : "status"}>{t(currencyError
                                        ? "Could not load default currency."
                                        : "Loading user information...")}</p>)}
                                {section === "appearance" && (
                                    <fieldset className="settings-theme-options">
                                        <legend>{t("Appearance")}</legend>
                                        {Object.entries(themeLabels).map(([value, label]) => (
                                            <label key={value}>
                                                <input type="radio" name="theme" value={value} checked={theme === value}
                                                    onChange={() => {
                                                        saveThemePreference(value);
                                                        setTheme(value);
                                                    }} />
                                                {t(label)}
                                            </label>
                                        ))}
                                    </fieldset>
                                )}
                            </section>
                        )}
                    </>
                ) : (
                    <>
                        <section aria-labelledby="settings-preferences">
                            <h2 id="settings-preferences" className="settings-group-title">{t("Preferences")}</h2>
                            <div className="settings-menu">{row("language")}{row("currency")}{row("appearance")}</div>
                        </section>
                        <section aria-labelledby="settings-security">
                            <h2 id="settings-security" className="settings-group-title">{t("Security")}</h2>
                            <div className="settings-menu">{row("password")}</div>
                        </section>
                    </>
                )}
            </div>
        </AppLayout>
    );
}
