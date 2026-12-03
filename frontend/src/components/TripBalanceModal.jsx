import { useCallback, useEffect, useMemo, useState } from "react";
import {
    cancelSettlement,
    confirmSettlement,
    createSettlement,
    getCurrentUser,
    getSettlements,
    rejectSettlement,
} from "../services/settlementService";

function formatMoney(amount, currency) {
    return `${Number(amount).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })} ${currency}`;
}

function formatDate(value) {
    if (!value) return "—";
    return new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

function initials(name) {
    return name?.trim().charAt(0).toUpperCase() || "?";
}

function TripBalanceModal({
    journeyId,
    isOpen,
    onClose,
    debts,
    balanceLoading,
    balanceError,
    refreshBalance,
}) {
    const [activeTab, setActiveTab] = useState("balance");
    const [currentUser, setCurrentUser] = useState(null);
    const [settlements, setSettlements] = useState([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyError, setHistoryError] = useState("");
    const [action, setAction] = useState(null);
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [reason, setReason] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const currentUserId = useMemo(() => {
        if (currentUser?.id) return currentUser.id;
        if (!currentUser?.email) return null;

        for (const debt of debts) {
            if (debt.fromUserEmail === currentUser.email) return debt.fromUserId;
            if (debt.toUserEmail === currentUser.email) return debt.toUserId;
        }

        for (const settlement of settlements) {
            if (settlement.fromUserEmail === currentUser.email) return settlement.fromUserId;
            if (settlement.toUserEmail === currentUser.email) return settlement.toUserId;
        }

        return null;
    }, [currentUser, debts, settlements]);

    const loadHistory = useCallback(async () => {
        try {
            setHistoryLoading(true);
            setHistoryError("");
            const data = await getSettlements(journeyId);
            setSettlements(data || []);
        } catch (error) {
            setHistoryError(error.message || "Payment history could not be loaded.");
        } finally {
            setHistoryLoading(false);
        }
    }, [journeyId]);

    useEffect(() => {
        if (!isOpen) return;

        setActiveTab("balance");
        setAction(null);
        Promise.all([getCurrentUser(), loadHistory()])
            .then(([user]) => setCurrentUser(user))
            .catch((error) => setHistoryError(error.message));
    }, [isOpen, loadHistory]);

    const pendingForCurrentUser = useMemo(
        () => settlements.filter(
            (item) =>
                item.status === "PENDING" &&
                (item.fromUserId === currentUserId || item.toUserId === currentUserId)
        ).length,
        [settlements, currentUserId]
    );

    if (!isOpen) return null;

    function beginRecord(debt) {
        setAction({ type: "record", debt });
        setAmount(String(debt.amount));
        setNote("");
        setReason("");
    }

    function beginReject(settlement) {
        setAction({ type: "reject", settlement });
        setReason("");
    }

    async function finishAction(callback, successMessage) {
        try {
            setSubmitting(true);
            await callback();
            await Promise.all([refreshBalance(), loadHistory()]);
            setAction(null);
            alert(`✅ ${successMessage}`);
        } catch (error) {
            alert(`❗ ${error.message || "Payment action failed"}`);
        } finally {
            setSubmitting(false);
        }
    }

    function submitRecord(event) {
        event.preventDefault();
        const paymentAmount = Number(amount);
        const debt = action.debt;

        if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
            alert("❗ Enter an amount greater than zero.");
            return;
        }

        if (paymentAmount > Number(debt.amount)) {
            alert("❗ Payment cannot exceed the outstanding balance.");
            return;
        }

        finishAction(
            () => createSettlement(journeyId, {
                fromUserId: debt.fromUserId,
                toUserId: debt.toUserId,
                amount: paymentAmount,
                currency: debt.currency,
                note: note.trim() || null,
            }),
            "Payment recorded and sent for confirmation."
        );
    }

    function submitReject(event) {
        event.preventDefault();
        if (!reason.trim()) {
            alert("❗ Please explain why the payment is being rejected.");
            return;
        }

        finishAction(
            () => rejectSettlement(
                journeyId,
                action.settlement.id,
                reason.trim()
            ),
            "Payment rejected."
        );
    }

    return (
        <div
            className="transaction-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !submitting) onClose();
            }}
        >
            <section
                className="transaction-modal balance-modal settlement-balance-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="balance-modal-title"
            >
                <div className="transaction-modal-header">
                    <div>
                        <p className="transaction-modal-eyebrow">Trip balance</p>
                        <h2 id="balance-modal-title">Who owes whom</h2>
                    </div>
                    <button
                        type="button"
                        className="transaction-modal-close"
                        onClick={onClose}
                        disabled={submitting}
                        aria-label="Close trip balance"
                    >
                        ×
                    </button>
                </div>

                <div className="balance-tabs" role="tablist">
                    <button
                        type="button"
                        className={activeTab === "balance" ? "active" : ""}
                        onClick={() => { setActiveTab("balance"); setAction(null); }}
                    >
                        Current balance
                    </button>
                    <button
                        type="button"
                        className={activeTab === "history" ? "active" : ""}
                        onClick={() => { setActiveTab("history"); setAction(null); }}
                    >
                        Payment history
                        {pendingForCurrentUser > 0 && (
                            <span className="pending-count">{pendingForCurrentUser}</span>
                        )}
                    </button>
                </div>

                <div className="balance-modal-body settlement-modal-body">
                    {activeTab === "balance" ? (
                        <>
                            <div className="balance-modal-summary">
                                <p>Suggested payments after all expenses are combined and simplified.</p>
                                {!balanceLoading && !balanceError && (
                                    <span className={`balance-status ${debts.length === 0 ? "settled" : "open"}`}>
                                        {debts.length === 0
                                            ? "All settled up"
                                            : `${debts.length} payment${debts.length === 1 ? "" : "s"}`}
                                    </span>
                                )}
                            </div>

                            {balanceLoading ? (
                                <div className="balance-message">Calculating trip balances…</div>
                            ) : balanceError ? (
                                <div className="balance-message balance-error">
                                    <span>{balanceError}</span>
                                    <button type="button" onClick={refreshBalance}>Try again</button>
                                </div>
                            ) : debts.length === 0 ? (
                                <div className="balance-empty">
                                    <span className="balance-empty-icon">✓</span>
                                    <div>
                                        <strong>Everyone is settled up</strong>
                                        <p>There are no outstanding payments for this journey.</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="debt-list">
                                    {debts.map((debt) => (
                                        <article
                                            className="debt-row settlement-debt-row"
                                            key={`${debt.fromUserId}-${debt.toUserId}-${debt.currency}`}
                                        >
                                            <div className="debt-person">
                                                <span className="debt-avatar debtor-avatar">{initials(debt.fromUserName)}</span>
                                                <div><small>Owes</small><strong>{debt.fromUserName}</strong></div>
                                            </div>
                                            <div className="debt-payment">
                                                <strong>{formatMoney(debt.amount, debt.currency)}</strong>
                                                <span aria-hidden="true">→</span>
                                            </div>
                                            <div className="debt-person debt-recipient">
                                                <span className="debt-avatar recipient-avatar">{initials(debt.toUserName)}</span>
                                                <div><small>Gets back</small><strong>{debt.toUserName}</strong></div>
                                            </div>
                                            {currentUserId === debt.fromUserId && (
                                                <button
                                                    type="button"
                                                    className="record-payment-button"
                                                    onClick={() => beginRecord(debt)}
                                                >
                                                    Record payment
                                                </button>
                                            )}
                                        </article>
                                    ))}
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="payment-history-panel">
                            <div className="payment-history-heading">
                                <div>
                                    <h3>Payment history</h3>
                                    <p>Payments stay here even when rejected or cancelled.</p>
                                </div>
                                <button type="button" onClick={loadHistory} disabled={historyLoading}>Refresh</button>
                            </div>

                            {historyLoading ? (
                                <div className="balance-message">Loading payment history…</div>
                            ) : historyError ? (
                                <div className="balance-message balance-error">{historyError}</div>
                            ) : settlements.length === 0 ? (
                                <div className="balance-empty"><div><strong>No payments yet</strong><p>Recorded payments will appear here.</p></div></div>
                            ) : (
                                <div className="payment-history-list">
                                    {settlements.map((item) => (
                                        <article className="payment-history-card" key={item.id}>
                                            <div className="payment-history-topline">
                                                <span className={`settlement-status status-${item.status.toLowerCase()}`}>{item.status}</span>
                                                <small>Payment #{item.id}</small>
                                            </div>
                                            <div className="payment-history-route">
                                                <strong>{item.fromUserName}</strong>
                                                <span>paid</span>
                                                <strong>{formatMoney(item.amount, item.currency)}</strong>
                                                <span>to</span>
                                                <strong>{item.toUserName}</strong>
                                            </div>
                                            <div className="payment-history-meta">
                                                <span>Recorded {formatDate(item.createdAt || item.settledAt)}</span>
                                                {item.respondedAt && <span>Updated {formatDate(item.respondedAt)}</span>}
                                            </div>
                                            {item.note && <p className="payment-note">Note: {item.note}</p>}
                                            {item.rejectionReason && <p className="rejection-note">Reason: {item.rejectionReason}</p>}

                                            {item.status === "PENDING" && (
                                                <div className="payment-history-actions">
                                                    {currentUserId === item.toUserId && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                className="confirm-payment-button"
                                                                onClick={() => finishAction(
                                                                    () => confirmSettlement(journeyId, item.id),
                                                                    "Payment confirmed."
                                                                )}
                                                            >
                                                                Confirm received
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="reject-payment-button"
                                                                onClick={() => beginReject(item)}
                                                            >
                                                                Reject
                                                            </button>
                                                        </>
                                                    )}
                                                    {currentUserId === item.fromUserId && (
                                                        <button
                                                            type="button"
                                                            className="cancel-payment-button"
                                                            onClick={() => {
                                                                if (confirm("Cancel this pending payment record?")) {
                                                                    finishAction(
                                                                        () => cancelSettlement(journeyId, item.id),
                                                                        "Payment cancelled."
                                                                    );
                                                                }
                                                            }}
                                                        >
                                                            Cancel payment
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </article>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {action?.type === "record" && (
                        <form className="payment-action-panel" onSubmit={submitRecord}>
                            <div>
                                <p className="transaction-modal-eyebrow">Record external payment</p>
                                <h3>Pay {action.debt.toUserName}</h3>
                                <p>This records cash, Zelle, Venmo, or another payment made outside Journey Ledger.</p>
                            </div>
                            <label>
                                Amount ({action.debt.currency})
                                <input
                                    type="number"
                                    min="0.01"
                                    max={action.debt.amount}
                                    step="0.01"
                                    value={amount}
                                    onChange={(event) => setAmount(event.target.value)}
                                    required
                                />
                            </label>
                            <label>
                                Note (optional)
                                <input
                                    type="text"
                                    maxLength="500"
                                    placeholder="Cash, Zelle, Venmo…"
                                    value={note}
                                    onChange={(event) => setNote(event.target.value)}
                                />
                            </label>
                            <div className="payment-action-buttons">
                                <button type="button" onClick={() => setAction(null)} disabled={submitting}>Back</button>
                                <button type="submit" className="save-button" disabled={submitting}>
                                    {submitting ? "Recording…" : "Record payment"}
                                </button>
                            </div>
                        </form>
                    )}

                    {action?.type === "reject" && (
                        <form className="payment-action-panel" onSubmit={submitReject}>
                            <div>
                                <p className="transaction-modal-eyebrow">Reject payment</p>
                                <h3>Payment #{action.settlement.id}</h3>
                                <p>The payer will see this reason in Payment History.</p>
                            </div>
                            <label>
                                Reason
                                <textarea
                                    maxLength="500"
                                    placeholder="For example: Payment not received"
                                    value={reason}
                                    onChange={(event) => setReason(event.target.value)}
                                    required
                                />
                            </label>
                            <div className="payment-action-buttons">
                                <button type="button" onClick={() => setAction(null)} disabled={submitting}>Back</button>
                                <button type="submit" className="reject-payment-button" disabled={submitting}>
                                    {submitting ? "Rejecting…" : "Reject payment"}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </section>
        </div>
    );
}

export default TripBalanceModal;
