import { t } from "../i18n/language";
import { useEffect, useState } from "react";
import AvatarEditor from "../components/AvatarEditor";
import AppLayout from "../components/AppLayout";
import { useNavigate } from "react-router-dom";
import { getCurrentUser } from "../services/userService";

import "../styles/AccountPage.css";

function AccountPage() {
    const [user, setUser] = useState(null);
    const navigate = useNavigate();

    useEffect(() => {
        async function loadUser() {
            try {
                const userData = await getCurrentUser();

                if (!userData) {
                    localStorage.removeItem("authToken");
                    navigate("/login");
                    return;
                }

                setUser(userData);
            } catch {
                localStorage.removeItem("authToken");
                navigate("/login");
            }
        }

        loadUser();
    }, [navigate]);

    if (!user) {
        return (
            <AppLayout title={t("Personal Information")}>
                <div className="page-container">
                    <div className="form-card">
                        <p style={{ textAlign: "center", color: "#6b7280" }}>{t("Loading user information...")}</p>
                    </div>
                </div>
            </AppLayout>
        );
    }

    return (
        <AppLayout title={t("Personal Information")}>
            <div className="page-container">
                <div className="form-card">
                    <div className="account-card">
                        <AvatarEditor name={[user.firstName, user.lastName].filter(Boolean).join(" ")} />
                        <div className="account-row">
                            <span className="account-label">{t("First Name")}</span>
                            <span className="account-value">{user.firstName}</span>
                        </div>

                        <div className="account-row">
                            <span className="account-label">{t("Last Name")}</span>
                            <span className="account-value">{user.lastName}</span>
                        </div>

                        <div className="account-row">
                            <span className="account-label">{t("Email")}</span>
                            <span className="account-value">{user.email}</span>
                        </div>

                        <div className="account-row">
                            <span className="account-label">{t("Preferred Currency")}</span>
                            <span className="account-value">{user.preferredCurrency}</span>
                        </div>
                    </div>
                </div>
            </div>
        </AppLayout>
    );
}

export default AccountPage;