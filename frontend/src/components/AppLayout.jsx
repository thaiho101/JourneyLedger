import { useNavigate, useLocation } from "react-router-dom";
import "../styles/Layout.css";
import { FaRegUserCircle } from "react-icons/fa";
import { MdOutlineTravelExplore, MdOutlineSettings, MdLogout } from "react-icons/md";
import { IoIosLogOut } from "react-icons/io";
import { FaArrowLeft } from "react-icons/fa6";
import NotificationBell from "./NotificationBell";

function AppLayout({ title, children, headerActions, mobileTitleActions, onNotificationActions, showBackButton = false }) {
    const navigate = useNavigate();
    const location = useLocation();

    const isJourneyActive = location.pathname.startsWith("/journeys");
    const isPersonalAccountActive = location.pathname.startsWith("/account");
    const isSettingsPageActive = location.pathname.startsWith("/settings");
    const isTransactionPageActive = location.pathname.includes("/transactions");

    const firstName = localStorage.getItem("firstName");
    const lastName = localStorage.getItem("lastName");

    function handleLogout() {
        const confirmed = confirm("Are you sure you want to log out?!");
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
                    <img src="/logo/logo.png" alt="Journey Ledger Logo" className="logo-img" />
                    <p>Journey Ledger</p>
                </div>

                <div className="sidebar-user-wrapper">
                    <FaRegUserCircle className="sidebar-user-icon" />
                    <p className="sidebar-user">{firstName} {lastName}</p>
                </div>

                <nav className="sidebar-nav">
                    <button
                        onClick={() => navigate("/journeys")}
                        className={isJourneyActive ? "active-nav" : ""}
                    >
                        Journeys
                    </button>
                    <button
                        onClick={() => navigate("/account")}
                        className={isPersonalAccountActive ? "active-nav" : ""}
                    >
                        Personal Account
                    </button>
                    <button
                        onClick={() => navigate("/settings")}
                        className={isSettingsPageActive ? "active-nav" : ""}
                    >
                        Settings
                    </button>
                    <button className="sidebar-logout" onClick={handleLogout}>
                        Log out <IoIosLogOut size={25} />
                    </button>
                </nav>
            </aside>

            <main className="main-area">
                <header className="topbar">
                    <div className="topbar-heading">
                        {(isTransactionPageActive || showBackButton) && (
                            <button
                                type="button"
                                className="header-back-btn"
                                aria-label="Go back"
                                onClick={() => location.key === "default" ? navigate("/journeys") : navigate(-1)}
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
                        <NotificationBell onActions={onNotificationActions} />
                        <button type="button" className="btn-logout header-logout" onClick={handleLogout} aria-label="Log out">
                            <MdLogout className="header-logout-icon" aria-hidden="true" />
                            <span>Log out</span>
                        </button>
                    </div>
                </header>

                <div className="content-area">{children}</div>
            </main>

            <div className="mobile-nav">
                <button
                    onClick={() => navigate("/journeys")}
                    className={isJourneyActive ? "active-nav" : ""}
                >
                    <MdOutlineTravelExplore style={{ fontSize: "24px" }} />
                    Journeys
                </button>

                <button
                    onClick={() => navigate("/account")}
                    className={isPersonalAccountActive ? "active-nav" : ""}
                >
                    <FaRegUserCircle style={{ fontSize: "24px" }} />
                    User
                </button>

                <button
                    onClick={() => navigate("/settings")}
                    className={isSettingsPageActive ? "active-nav" : ""}
                >
                    <MdOutlineSettings style={{ fontSize: "24px" }} />
                    Settings
                </button>
            </div>

        </div>
    );
}

export default AppLayout;
