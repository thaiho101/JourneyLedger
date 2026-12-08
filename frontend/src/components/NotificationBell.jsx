import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FaBell } from "react-icons/fa";
import { API_BASE_URL } from "../config";
import "../styles/NotificationBell.css";

async function request(path = "", body, signal) {
    const response = await fetch(`${API_BASE_URL}/api/notifications${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
            Authorization: `Bearer ${localStorage.getItem("authToken")}`,
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
    });
    if (response.status === 403 && path.endsWith("/read")) {
        throw new Error("You no longer have access to this journey.");
    }
    if (!response.ok) throw new Error("Could not load notifications.");
    return response.status === 204 ? null : response.json();
}

function notificationMessage(item) {
    if (item.message) return item.message;
    const amount = `${Number(item.amount).toFixed(2)} ${item.currency}`;
    switch (item.kind) {
        case "PAYMENT_CONFIRMED":
            return `${item.actor} confirmed receiving your ${amount} payment.`;
        case "PAYMENT_REJECTED":
            return `${item.actor} rejected your ${amount} payment.`;
        case "PAYMENT_CANCELLED":
            return `${item.actor} canceled their ${amount} payment.`;
        default:
            return item.paymentId != null
                ? `${item.actor} says they paid you ${amount}`
                : `${item.actor} shared this journey with you`;
    }
}

export default function NotificationBell({ onActions }) {
    const navigate = useNavigate();
    const location = useLocation();
    const dialog = useRef(null);
    const trigger = useRef(null);
    const [inbox, setInbox] = useState(null);
    const latestRequest = useRef(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [showPrevious, setShowPrevious] = useState(false);
    const [showActions, setShowActions] = useState(false);

    const load = useCallback(async (markSeen = false) => {
        latestRequest.current?.abort();
        const controller = new AbortController();
        latestRequest.current = controller;
        if (markSeen) setLoading(true);
        setError("");
        try {
            const data = await request("", undefined, controller.signal);
            setInbox(data);
            onActions?.(data.actions);
            if (markSeen) {
                const ids = [...data.actions, ...data.updates]
                    .map((item) => item.notificationId).filter((id) => id != null);
                await request("/seen", ids, controller.signal);
                setInbox({ ...data, newCount: 0 });
            }
        } catch (failure) {
            if (failure.name !== "AbortError") setError(failure.message);
        } finally {
            if (latestRequest.current === controller && markSeen) setLoading(false);
        }
    }, [onActions]);

    useEffect(() => {
        const refresh = () => {
            if (!dialog.current?.open) void load();
        };
        refresh();
        window.addEventListener("focus", refresh);
        window.addEventListener("journey-notifications-changed", refresh);
        const timer = window.setInterval(() => {
            if (!document.hidden) refresh();
        }, 30000);
        return () => {
            latestRequest.current?.abort();
            window.clearInterval(timer);
            window.removeEventListener("focus", refresh);
            window.removeEventListener("journey-notifications-changed", refresh);
        };
    }, [load, location.key]);

    const actions = inbox?.actions ?? [];
    const updates = inbox?.updates ?? [];
    const newCount = inbox?.newCount ?? 0;

    async function follow(item) {
        try {
            if (item.notificationId != null) await request(`/${item.notificationId}/read`, {});
        } catch (failure) {
            setError(failure.message);
            return;
        }
        setError("");
        dialog.current.close();
        const transactionState = item.transactionId == null ? undefined : {
            focusTransactionId: item.transactionId,
            transactionDeleted: item.kind === "TRANSACTION_DELETED",
        };
        navigate(`/journeys/${item.journeyId}/transactions`, {
            state: item.paymentId == null ? transactionState : {
                openBalanceModal: true, balanceTab: "history", focusPaymentId: item.paymentId,
            },
        });
    }

    function renderItem(item) {
        const payment = item.paymentId != null;
        return (
            <button type="button" key={item.notificationId ?? `payment-${item.paymentId}`}
                className={`notification-item${item.read ? "" : " notification-unread"}`}
                onClick={() => void follow(item)}>
                <strong>{item.journeyName}</strong>
                <span>{notificationMessage(item)}</span>
                {payment && <span className="notification-review">
                    {item.kind === "PAYMENT" ? "Review →" : "View payment →"}
                </span>}
            </button>
        );
    }

    return (
        <>
            <button type="button" ref={trigger} className="notification-trigger"
                aria-label={`Notifications: ${newCount} new, ${actions.length} action needed`}
                aria-haspopup="dialog"
                onClick={() => {
                    setShowActions(false);
                    setShowPrevious(false);
                    if (trigger.current) {
                        dialog.current.style.setProperty("--notification-anchor",
                            `${Math.max(16, window.innerWidth - trigger.current.getBoundingClientRect().right)}px`);
                        dialog.current.style.setProperty("--notification-top",
                            `${trigger.current.getBoundingClientRect().bottom + 8}px`);
                    }
                    dialog.current.showModal();
                    void load(true);
                }}>
                {/* <FaBell aria-hidden="true" /> */}
                <span className="notification-bell-icon" aria-hidden="true">🔔</span>
                {newCount > 0 && <span className="notification-new-count">{newCount > 99 ? "99+" : newCount}</span>}
                {actions.length > 0 && <span className="notification-action-count">{actions.length}</span>}
            </button>
            <dialog ref={dialog} className="notification-panel" aria-label="Notifications"
                onClick={(event) => {
                    if (event.target !== event.currentTarget) return;

                    const panel = event.currentTarget;
                    const { left, right, top, bottom } = panel.getBoundingClientRect();
                    const outside = event.clientX < left || event.clientX >= right
                        || event.clientY < top || event.clientY >= bottom;

                    if (outside) panel.close();
                }}
                onClose={() => trigger.current?.focus()}>
                <header><strong>Notifications</strong>
                    <button type="button" onClick={() => dialog.current.close()} aria-label="Close notifications">×</button>
                </header>
                {loading ? <p role="status">Loading notifications…</p> : (
                    <>
                        {error && <p role="alert">{error} <button type="button" onClick={() => void load(true)}>Retry</button></p>}
                        {actions.length > 0 && (
                            <section>
                                <h2>Action needed · {actions.length}</h2>
                                {(showActions ? actions : actions.slice(0, 5)).map(renderItem)}
                                {!showActions && actions.length > 5 && (
                                    <button type="button" onClick={() => setShowActions(true)}>View all actions</button>
                                )}
                            </section>
                        )}
                        <section>
                            <h2>Recent updates</h2>
                            {updates.length === 0 && <p>No recent updates.</p>}
                            {updates.slice(0, 5).map(renderItem)}
                        </section>
                        {updates.length > 5 && (
                            showPrevious ? <section><h2>Previous notifications</h2>{updates.slice(5).map(renderItem)}</section>
                                : <button type="button" onClick={() => setShowPrevious(true)}>Previous notifications</button>
                        )}
                    </>
                )}
            </dialog>
        </>
    );
}
