import { t } from "../i18n/language";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getAvatar } from "../services/userService";
import { AvatarContext } from "./avatarContext";
import AccountAvatar from "./AccountAvatar";
import { useNavigate, useLocation } from "react-router-dom";
import "../styles/Layout.css";
import { MdLogout } from "react-icons/md";
import { LuLuggage, LuSettings } from "react-icons/lu";
import { IoIosLogOut } from "react-icons/io";
import { FaArrowLeft } from "react-icons/fa6";
import NotificationBell from "./NotificationBell";
import { MobileDockContext } from "./mobileDockContext";

function AppLayout({ title, children, headerActions, mobileTitleActions, mobileTopActions, onNotificationActions, showBackButton = false, backTo }) {
    const navigate = useNavigate();
    const location = useLocation();

    const isJourneyActive = location.pathname.startsWith("/journeys");
    const isPersonalAccountActive = location.pathname.startsWith("/account");
    const isSettingsPageActive = location.pathname.startsWith("/settings");
    const isTransactionPageActive = location.pathname.includes("/transactions");

    const dockIndex = isSettingsPageActive ? 1 : isPersonalAccountActive ? 3 : 0;
    const lastDockIndex = useContext(MobileDockContext);
    const dockIndicator = useRef(null);
    useLayoutEffect(() => {
        if (!lastDockIndex || !window.matchMedia("(max-width: 768px)").matches) return;
        const previous = lastDockIndex.get();
        lastDockIndex.set(dockIndex);
        if (previous == null || previous === dockIndex ||
            window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        dockIndicator.current?.animate?.([
            { transform: `translateX(${previous * 100}%)` },
            { transform: `translateX(${dockIndex * 100}%)` },
        ], { duration: 300, easing: "cubic-bezier(.2,.75,.2,1)" });
    }, [dockIndex, lastDockIndex]);

    function navigateFromDock(path) {
        const notifications = document.querySelector(".notification-panel[data-mobile][open]");
        if (location.pathname === path) {
            notifications?.close();
            return;
        }
        if (notifications) lastDockIndex?.set(2);
        navigate(path);
    }

    const firstName = localStorage.getItem("firstName");
    const lastName = localStorage.getItem("lastName");

    const accountName = [firstName, lastName].filter(Boolean).join(" ");
    const [notificationDock, setNotificationDock] = useState(null);
    const [source, setSource] = useState(null);
    const [avatarRevision, setAvatarRevision] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        getAvatar(controller.signal).then((image) => {
            if (controller.signal.aborted) return;
            setSource(image ? URL.createObjectURL(image) : null);
        }).catch(() => {
            if (!controller.signal.aborted) setSource(null);
        });
        return () => controller.abort();
    }, [avatarRevision]);

    useEffect(() => () => {
        if (source) URL.revokeObjectURL(source);
    }, [source]);

    function handleLogout() {
        const confirmed = confirm(t("Are you sure you want to log out?!"));
        if (!confirmed) {
            return;
        }

        localStorage.removeItem("authToken");
        navigate("/login");
    }

    return (
        <div className="app-layout">
            <aside className="sidebar">
                <div className="sidebar-logo">
                    <img src="/logo/logo.png" alt={t("Journey Ledger Logo")} className="logo-img" />
                    <p>Journey Ledger</p>
                </div>

                <button type="button" className="sidebar-user-wrapper" onClick={() => navigate("/account")}>
                    <AccountAvatar name={accountName} source={source} />
                    <span className="sidebar-user">{accountName}</span>
                </button>

                <nav className="sidebar-nav">
                    <button
                        onClick={() => navigate("/journeys")}
                        className={isJourneyActive ? "active-nav" : ""}
                    >{t("Journeys")}</button>
                    <button
                        onClick={() => navigate("/account")}
                        className={isPersonalAccountActive ? "active-nav" : ""}
                    >{t("Personal Account")}</button>
                    <button
                        onClick={() => navigate("/settings")}
                        className={isSettingsPageActive ? "active-nav" : ""}
                    >{t("Settings")}</button>
                    <button className="sidebar-logout" onClick={handleLogout}>{t("Log out")}{" "}<IoIosLogOut size={25} />
                    </button>
                </nav>
            </aside>

            <main className="main-area">
                <header className="topbar">
                    <div className="topbar-heading">
                        {(isTransactionPageActive || showBackButton || backTo) && (
                            <button
                                type="button"
                                className={backTo ? "header-back-btn header-back-btn--destination" : "header-back-btn"}
                                aria-label={t("Go back")}
                                onClick={() => {
                                    if (backTo) navigate(backTo, { replace: true });
                                    else if (location.key === "default") navigate("/journeys");
                                    else navigate(-1);
                                }}
                            >
                                <FaArrowLeft aria-hidden="true" />
                            </button>
                        )}
                        <div className="topbar-title">{title}</div>
                    </div>
                    {(mobileTitleActions || headerActions) && (
                        <div className="mobile-header-actions">
                            {mobileTitleActions || headerActions}
                        </div>
                    )}

                    <div className="topbar-actions">
                        {headerActions && <div className="desktop-header-actions">{headerActions}</div>}
                        {mobileTopActions && <div className="mobile-top-actions">{mobileTopActions}</div>}
                        <NotificationBell onActions={onNotificationActions} dock={notificationDock} />
                        <button type="button" className="btn-logout header-logout" onClick={handleLogout} aria-label={t("Log out")}>
                            <MdLogout className="header-logout-icon" aria-hidden="true" />
                            <span>{t("Log out")}</span>
                        </button>
                    </div>
                </header>

                <AvatarContext.Provider value={{ source, reload: () => setAvatarRevision((value) => value + 1) }}>
                    <div className="content-area">{children}</div>
                </AvatarContext.Provider>
            </main>

            <nav className="mobile-nav" aria-label={t("Navigation")} style={{ "--dock-index": dockIndex }}>
                <span className="mobile-nav-indicator" ref={dockIndicator} aria-hidden="true" />
                <button type="button" onClick={() => navigateFromDock("/journeys")} aria-label={t("Journeys")}
                    className={isJourneyActive ? "active-nav" : ""} aria-current={isJourneyActive ? "page" : undefined}>
                    <LuLuggage size={24} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => navigateFromDock("/settings")} aria-label={t("Settings")}
                    className={isSettingsPageActive ? "active-nav" : ""} aria-current={isSettingsPageActive ? "page" : undefined}>
                    <LuSettings size={24} aria-hidden="true" />
                </button>
                <div className="mobile-notification-slot" ref={setNotificationDock} />
                <button type="button" onClick={() => navigateFromDock("/account")} aria-label={t("User")}
                    className={isPersonalAccountActive ? "active-nav" : ""} aria-current={isPersonalAccountActive ? "page" : undefined}>
                    <AccountAvatar name={accountName} source={source} className="account-avatar mobile-account-avatar" />
                </button>
            </nav>

        </div>
    );
}

export default AppLayout;
