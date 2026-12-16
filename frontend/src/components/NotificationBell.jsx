import { t } from "../i18n/language";
import { formatMoney } from "../utils/money";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FiBell, FiCheck, FiDollarSign, FiEdit2, FiFileText, FiTrash2, FiUserPlus, FiX } from "react-icons/fi";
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
        throw new Error(t("You no longer have access to this journey."));
    }
    if (!response.ok) throw new Error(t("Could not load notifications."));
    return response.status === 204 ? null : response.json();
}

const notificationStyles = {
    PAYMENT: { Icon: FiDollarSign, tone: "payment" },
    PAYMENT_CONFIRMED: { Icon: FiCheck, tone: "positive" },
    PAYMENT_REJECTED: { Icon: FiX, tone: "removed" },
    PAYMENT_CANCELLED: { Icon: FiX, tone: "payment" },
    TRANSACTION_CREATED: { Icon: FiFileText, tone: "positive", phrase: " added " },
    TRANSACTION_UPDATED: { Icon: FiEdit2, tone: "edited", phrase: " updated " },
    TRANSACTION_DELETED: { Icon: FiTrash2, tone: "removed", phrase: " deleted " },
    SHARE: { Icon: FiUserPlus, tone: "shared", phrase: " shared " },
    SHARE_MEMBER_ADDED: { Icon: FiUserPlus, tone: "shared", phrase: " shared " },
    SHARE_EDIT_GRANTED: { Icon: FiEdit2, tone: "shared", phrase: " gave you edit access to " },
};

function notificationText(item, phrase) {
    if (item.message) {
        // Older events contain the actor only in the stored message.
        const prefix = item.actor && item.message.startsWith(item.actor + phrase) ? item.actor : null;
        const splitAt = prefix?.length ?? (phrase ? item.message.indexOf(phrase) : -1);
        return splitAt > 0
            ? { actor: item.message.slice(0, splitAt), detail: item.message.slice(splitAt) }
            : { detail: item.message };
    }
    return { actor: item.actor, detail: " shared this journey with you" };
}

function notificationDetail(item, detail, phrase) {
    if (item.paymentId != null && item.amount != null && item.currency) {
        const amount = formatMoney(item.amount, item.currency);
        const outgoing = item.kind === "PAYMENT_CONFIRMED" || item.kind === "PAYMENT_REJECTED";
        const amountClass = outgoing ? "expense-color" : item.kind === "PAYMENT" ? "deposit-color" : undefined;
        const { prefix, suffix } = {
            PAYMENT: { prefix: " says they paid you ", suffix: "" },
            PAYMENT_CONFIRMED: { prefix: " confirmed receiving your ", suffix: " payment." },
            PAYMENT_REJECTED: { prefix: " rejected your ", suffix: " payment." },
            PAYMENT_CANCELLED: { prefix: " canceled their ", suffix: " payment." },
        }[item.kind] ?? {};
        if (prefix) return <>{t(prefix)}<strong className={amountClass}>{amount}</strong>{t(suffix)}</>;
    }
    let translatedDetail = phrase && detail.startsWith(phrase)
        ? t(phrase) + detail.slice(phrase.length)
        : t(detail);
    if (item.kind === "SHARE" || item.kind === "SHARE_MEMBER_ADDED") {
        const prefix = ` shared ${item.journeyName}`;
        if (detail.startsWith(prefix)) {
            const tail = detail.slice(prefix.length);
            if (tail.startsWith(" with you. ")) {
                translatedDetail = t(" shared {journey} with you. ", { journey: item.journeyName })
                    + t(tail.slice(" with you. ".length));
            } else if (tail.startsWith(" with ")) {
                translatedDetail = t(" shared {journey} with {person}", {
                    journey: item.journeyName, person: tail.slice(" with ".length),
                });
            }
        }
    }
    if (!item.kind?.startsWith("TRANSACTION_")) return translatedDetail;

    // Transaction messages end with the recorded amount and, for edits, the changed fields.
    const parts = /^(.* · )([A-Z]{3}) (-?\d+(?:\.\d+)?)( · [^·]*)?$/s.exec(translatedDetail);
    if (!parts) return translatedDetail;
    const amountClass = item.transactionType === "DEPOSIT" ? "deposit-color"
        : item.transactionType === "EXPENSE" ? "expense-color" : undefined;
    return <>{parts[1]}<strong className={amountClass}>{formatMoney(parts[3], parts[2])}</strong>{parts[4]}</>;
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
            deletedTransactionMessage: item.kind === "TRANSACTION_DELETED" ? item.message ?? "" : null,
        };
        navigate(`/journeys/${item.journeyId}/transactions`, {
            state: item.paymentId == null ? transactionState : {
                openBalanceModal: true, balanceTab: "history", focusPaymentId: item.paymentId,
            },
        });
    }

    function renderItem(item) {
        const payment = item.paymentId != null;
        const { Icon = FiBell, tone = "edited", phrase } = notificationStyles[item.kind] ?? {};
        const { actor, detail } = notificationText(item, phrase);
        return (
            <button type="button" key={item.notificationId ?? `payment-${item.paymentId}`}
                className={`notification-item${item.read ? "" : " notification-unread"}`}
                onClick={() => void follow(item)}>
                <strong>{item.journeyName}</strong>
                <span className="notification-item-copy">
                    <Icon aria-hidden="true" className={`notification-event-icon notification-event-icon--${tone}`} />
                    {actor && <strong className="notification-actor">{actor}</strong>}
                    {notificationDetail(item, detail, phrase)}
                </span>
                {payment && <span className="notification-review">
                    {item.kind === "PAYMENT" ? t("Review →") : t("View payment →")}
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
                <span className="notification-bell-icon" aria-hidden="true">🔔</span>
                {newCount > 0 && <span className="notification-new-count">{newCount > 99 ? "99+" : newCount}</span>}
                {actions.length > 0 && <span className="notification-action-count">{actions.length}</span>}
            </button>
            <dialog ref={dialog} className="notification-panel" aria-label={t("Notifications")}
                onClick={(event) => {
                    if (event.target !== event.currentTarget) return;

                    const panel = event.currentTarget;
                    const { left, right, top, bottom } = panel.getBoundingClientRect();
                    const outside = event.clientX < left || event.clientX >= right
                        || event.clientY < top || event.clientY >= bottom;

                    if (outside) panel.close();
                }}
                onClose={() => trigger.current?.focus()}>
                <header><strong>{t("Notifications")}</strong>
                    <button type="button" onClick={() => dialog.current.close()} aria-label={t("Close notifications")}>×</button>
                </header>
                {loading ? <p role="status">{t("Loading notifications…")}</p> : (
                    <>
                        {error && <p role="alert">{error} <button type="button" onClick={() => void load(true)}>{t("Retry")}</button></p>}
                        {actions.length > 0 && (
                            <section>
                                <h2>{t("Action needed ·")}{" "}{actions.length}</h2>
                                {(showActions ? actions : actions.slice(0, 5)).map(renderItem)}
                                {!showActions && actions.length > 5 && (
                                    <button type="button" onClick={() => setShowActions(true)}>{t("View all actions")}</button>
                                )}
                            </section>
                        )}
                        <section>
                            <h2>{t("Recent updates")}</h2>
                            {updates.length === 0 && <p>{t("No recent updates.")}</p>}
                            {updates.slice(0, 5).map(renderItem)}
                        </section>
                        {updates.length > 5 && (
                            showPrevious ? <section><h2>{t("Previous notifications")}</h2>{updates.slice(5).map(renderItem)}</section>
                                : <button type="button" onClick={() => setShowPrevious(true)}>{t("Previous notifications")}</button>
                        )}
                    </>
                )}
            </dialog>
        </>
    );
}
