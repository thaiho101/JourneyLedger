import usePendingAction from "../hooks/usePendingAction";
import { t } from "../i18n/language";
import { formatMoney } from "../utils/money";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { FiBell, FiCheck, FiDollarSign, FiEdit2, FiFileText, FiTrash2, FiUserPlus, FiX } from "react-icons/fi";
import { LuBell } from "react-icons/lu";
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
    LOAN_PENDING: { Icon: FiDollarSign, tone: "payment" },
    LOAN_CONFIRMED: { Icon: FiCheck, tone: "positive" },
    LOAN_REJECTED: { Icon: FiX, tone: "removed" },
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
    if (item.loanId != null) {
        const phrases = item.repayment
            ? { LOAN_PENDING: " requested confirmation of a repayment of ", LOAN_CONFIRMED: " confirmed your repayment of ", LOAN_REJECTED: " rejected your repayment of " }
            : { LOAN_PENDING: " requested confirmation of a loan of ", LOAN_CONFIRMED: " confirmed your loan request for ", LOAN_REJECTED: " rejected your loan request for " };
        return <>{t(phrases[item.kind])}<strong>{formatMoney(item.amount, item.currency)}</strong></>;
    }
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

export default function NotificationBell({ onActions, dock }) {
    const openingItem = usePendingAction();
    const navigate = useNavigate();
    const location = useLocation();
    const dialog = useRef(null);
    const trigger = useRef(null);
    const list = useRef(null);
    const [inbox, setInbox] = useState(null);
    const latestRequest = useRef(null);
    const [error, setError] = useState("");
    const [mobileLimit, setMobileLimit] = useState(null);
    const [showPrevious, setShowPrevious] = useState(false);
    const [showActions, setShowActions] = useState(false);

    const load = useCallback(async () => {
        if (latestRequest.current) return;
        const controller = new AbortController();
        latestRequest.current = controller;
        setError("");
        try {
            const data = await request("", undefined, controller.signal);
            if (controller.signal.aborted) return;
            setInbox(data);
            onActions?.(data.actions);
            if (dialog.current?.open && data.newCount > 0) {
                const ids = [...data.actions, ...data.updates]
                    .map((item) => item.notificationId).filter((id) => id != null);
                if (ids.length) {
                    await request("/seen", ids, controller.signal);
                    if (!controller.signal.aborted) {
                        setInbox((current) => current === data ? { ...current, newCount: 0 } : current);
                    }
                }
            }
        } catch (failure) {
            if (!controller.signal.aborted) setError(failure.message);
        } finally {
            if (latestRequest.current === controller) {
                latestRequest.current = null;
            }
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
            latestRequest.current = null;
            window.clearInterval(timer);
            window.removeEventListener("focus", refresh);
            window.removeEventListener("journey-notifications-changed", refresh);
        };
    }, [load, location.key]);

    useEffect(() => {
        if (dialog.current?.open) dialog.current.close();
    }, [location.key]);

    useEffect(() => {
        const breakpoint = window.matchMedia("(max-width: 768px)");
        const closeOnLayoutChange = () => dialog.current?.close();
        breakpoint.addEventListener("change", closeOnLayoutChange);
        return () => breakpoint.removeEventListener("change", closeOnLayoutChange);
    }, []);

    const actions = inbox?.actions ?? [];
    const updates = inbox?.updates ?? [];
    const newCount = inbox?.newCount ?? 0;

    async function follow(item, key) {
        if (!openingItem.start(key)) return;
        try {
            if (item.notificationId != null) await request(`/${item.notificationId}/read`, {});
        } catch (failure) {
            setError(failure.message);
            return;
        } finally {
            openingItem.finish();
        }
        setError("");
        dialog.current.close();
        const transactionState = item.transactionId == null ? undefined : {
            focusTransactionId: item.transactionId,
            deletedTransactionMessage: item.kind === "TRANSACTION_DELETED" ? item.message ?? "" : null,
        };
        navigate(`/journeys/${item.journeyId}/transactions`, {
            state: item.loanId != null
                ? { openBalanceModal: true, balanceTab: "loans", focusLoanId: item.loanId }
                : item.paymentId == null ? transactionState : {
                openBalanceModal: true, balanceTab: "history", focusPaymentId: item.paymentId,
            },
        });
    }

    function renderItem(item) {
        const payment = item.paymentId != null;
        const loan = item.loanId != null;
        const { Icon = FiBell, tone = "edited", phrase } = notificationStyles[item.kind] ?? {};
        const { actor, detail } = notificationText(item, phrase);
        const key = item.notificationId ?? `${item.kind}-${item.loanEntryId ?? item.paymentId}`;
        const pending = openingItem.pending === key;
        return (
            <button type="button" key={key}
                disabled={openingItem.pending !== null} aria-busy={pending} data-pending={pending}
                className={`notification-item${item.read ? "" : " notification-unread"}`}
                onClick={() => void follow(item, key)}>
                <strong>{item.journeyName}</strong>
                <span className="notification-item-copy">
                    <Icon aria-hidden="true" className={`notification-event-icon notification-event-icon--${tone}`} />
                    {actor && <strong className="notification-actor">{actor}</strong>}
                    {notificationDetail(item, detail, phrase)}
                </span>
                {(payment || loan) && <span className="notification-review">
                    {item.kind === "PAYMENT" || item.kind === "LOAN_PENDING" ? t("Review →")
                        : loan ? t("View loan →") : t("View payment →")}
                </span>}
            </button>
        );
    }

    function openNotifications(event) {
        const panel = dialog.current;
        if (panel.open) return;
        const button = event.currentTarget;
        trigger.current = button;
        setShowActions(false);
        setShowPrevious(false);
        const bounds = button.getBoundingClientRect();
        panel.style.setProperty("--notification-anchor", `${Math.max(16, window.innerWidth - bounds.right)}px`);
        panel.style.setProperty("--notification-top", `${bounds.bottom + 8}px`);
        const mobile = button.classList.contains("notification-dock-trigger");
        panel.toggleAttribute("data-mobile", mobile);
        setMobileLimit(mobile ? 15 : null);
        if (mobile) {
            panel.show();
        } else {
            panel.showModal();
        }
        panel.scrollTop = 0;
        list.current.scrollTop = 0;
        void load();
    }

    function badges() {
        return <>
            {newCount > 0 && <span className="notification-new-count">{newCount > 99 ? "99+" : newCount}</span>}
            {actions.length > 0 && <span className="notification-action-count">{actions.length}</span>}
        </>;
    }

    const triggerLabel = `${t("Notifications")} · ${t("New notifications")}: ${newCount} · ${t("Action needed ·")} ${actions.length}`;
    return (
        <>
            <button type="button" className="notification-trigger" aria-label={triggerLabel}
                aria-haspopup="dialog" onClick={openNotifications}>
                <span className="notification-bell-icon" aria-hidden="true">🔔</span>
                {badges()}
            </button>
            {dock && createPortal(
                <button type="button" className="notification-dock-trigger"
                    aria-label={`${t("Notifications")} · ${t("New notifications")}: ${newCount}`}
                    aria-haspopup="dialog" onClick={openNotifications}>
                    <span className="notification-dock-icon" aria-hidden="true">
                        <LuBell size={24} />
                        {newCount > 0 && <span className="notification-new-count">{newCount > 99 ? "99+" : newCount}</span>}
                    </span>
                </button>, dock)}
            {createPortal(<dialog ref={dialog} className="notification-panel" aria-label={t("Notifications")}
                onClick={(event) => {
                    if (event.target !== event.currentTarget) return;

                    const panel = event.currentTarget;
                    const { left, right, top, bottom } = panel.getBoundingClientRect();
                    const outside = event.clientX < left || event.clientX >= right
                        || event.clientY < top || event.clientY >= bottom;

                    if (outside) panel.close();
                }}
                onClose={(event) => {
                    if (!event.currentTarget.hasAttribute("data-mobile")) trigger.current?.focus({ preventScroll: true });
                }}>
                <header>
                    <strong>{t("Notifications")}</strong>
                    <button type="button" className="notification-close" onClick={() => dialog.current.close()} aria-label={t("Close notifications")}>×</button>
                </header>
                <div className="notification-list" ref={list}>
                    {error && <p role="alert">{error} <button type="button" onClick={() => void load()}>{t("Retry")}</button></p>}
                    {!inbox && !error && <p className="notification-loading" role="status">{t("Loading notifications…")}</p>}
                    {inbox && (
                        <>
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
                                {updates.slice(0, mobileLimit ?? 5).map(renderItem)}
                            </section>
                            {mobileLimit != null && updates.length > mobileLimit && (
                                <button type="button" className="notification-older" onClick={() => setMobileLimit((limit) => limit + 15)}>
                                    {t("View older notifications")}
                                </button>
                            )}
                            {mobileLimit == null && updates.length > 5 && (
                                showPrevious ? <section><h2>{t("Previous notifications")}</h2>{updates.slice(5).map(renderItem)}</section>
                                    : <button type="button" onClick={() => setShowPrevious(true)}>{t("Previous notifications")}</button>
                            )}
                        </>
                    )}
                </div>
            </dialog>, document.body)}
        </>
    );
}
