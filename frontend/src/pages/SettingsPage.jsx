import usePendingAction from "../hooks/usePendingAction";
import { t } from "../i18n/language";
import LanguagePicker from "../components/LanguagePicker";
import { useState } from "react";
import AppLayout from "../components/AppLayout";
import { changePassword } from "../services/settingsService";
import "../styles/SettingsPage.css";
import { PiEyeClosedDuotone } from "react-icons/pi";
import { FaRegEye } from "react-icons/fa";
import { TbLockPassword } from "react-icons/tb";




function SettingsPage() {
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
        <AppLayout title={t("Settings")}>
            <div className="settings-layout">
                <section className="settings-card settings-language" aria-label={t("Language")}>
                    <LanguagePicker />
                </section>
                <section className="settings-card" aria-labelledby="settings-password-title">

                    <h2 className="settings-title" id="settings-password-title">{t("Change Password")}</h2>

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

            </div>
        </AppLayout>
    );
}

export default SettingsPage;