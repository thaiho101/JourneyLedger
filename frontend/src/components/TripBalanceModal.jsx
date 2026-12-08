import { useCallback, useEffect, useMemo, useState } from "react";
import {
    cancelSettlement,
    confirmSettlement,
    createSettlement,
    getCurrentUser,
    getBalanceDetails,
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
    initialTab = "balance",
    focusPaymentId = null,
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
    const [balanceDetails, setBalanceDetails] = useState(null);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [detailsError, setDetailsError] = useState("");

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

        setActiveTab(initialTab === "history" ? "history" : "balance");
        setAction(null);
        setBalanceDetails(null);
        Promise.all([getCurrentUser(), loadHistory()])
            .then(([user]) => setCurrentUser(user))
            .catch((error) => setHistoryError(error.message));
    }, [isOpen, loadHistory, initialTab]);

    const pendingForCurrentUser = useMemo(
        () => settlements.filter(
            (item) =>
                item.status === "PENDING" &&
                item.toUserId === currentUserId
        ).length,
        [settlements, currentUserId]
    );

    useEffect(() => {
        if (!isOpen || activeTab !== "history" || historyLoading || focusPaymentId == null) return;
        document.getElementById(`payment-history-${focusPaymentId}`)?.scrollIntoView({ block: "nearest" });
    }, [activeTab, focusPaymentId, historyLoading, isOpen, settlements]);

    if (!isOpen) return null;

    function getAvailableDebtAmount(debt) {
        const pendingAmount = settlements
            .filter((item) =>
                item.status === "PENDING" &&
                item.fromUserId === debt.fromUserId &&
                item.toUserId === debt.toUserId &&
                item.currency === debt.currency
            )
            .reduce((total, item) => total + Number(item.amount), 0);

        return Math.max(0, Number(debt.amount) - pendingAmount);
    }

    function beginRecord(debt) {
        const availableAmount = getAvailableDebtAmount(debt);
        setAction({ type: "record", debt, availableAmount });
        setAmount(String(availableAmount));
        setNote("");
        setReason("");
    }

    function beginReject(settlement) {
        setAction({ type: "reject", settlement });
        setReason("");
    }

    async function showBalanceDetails(debt) {
        try {
            setAction({ type: "details", debt });
            setBalanceDetails(null);
            setDetailsError("");
            setDetailsLoading(true);
            setBalanceDetails(await getBalanceDetails(journeyId, debt));
        } catch (error) {
            setDetailsError(error.message || "Balance details could not be loaded.");
        } finally {
            setDetailsLoading(false);
        }
    }

    async function finishAction(callback, successMessage) {
        try {
            setSubmitting(true);
            await callback();
            window.dispatchEvent(new Event("journey-notifications-changed"));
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

        if (paymentAmount > action.availableAmount) {
            alert("❗ Payment cannot exceed the balance available after pending payments.");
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
                className={`transaction-modal balance-modal settlement-balance-modal ${
                    action?.type === "details" ? "balance-details-open" : ""
                }`}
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
                                            {currentUserId === debt.fromUserId && getAvailableDebtAmount(debt) > 0 && (
                                                <button
                                                    type="button"
                                                    className="record-payment-button"
                                                    onClick={() => beginRecord(debt)}
                                                >
                                                    Record payment
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                className="balance-details-button"
                                                onClick={() => showBalanceDetails(debt)}
                                            >
                                                View details
                                            </button>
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
                                        <article id={`payment-history-${item.id}`} className="payment-history-card" key={item.id}>
                                            <div className="payment-history-topline">
                                                <span className={`settlement-status status-${item.status.toLowerCase()}`}>{item.status}</span>
                                                <small>Payment #{item.id}</small>
                                            </div>
                                            <div className="payment-history-route">
                                                {item.status === "PENDING" && currentUserId === item.toUserId ? (
                                                    <>
                                                        <strong>{item.fromUserName}</strong>
                                                        <span>says they paid you</span>
                                                        <strong>{formatMoney(item.amount, item.currency)}</strong>
                                                    </>
                                                ) : item.status === "PENDING" && currentUserId === item.fromUserId ? (
                                                    <>
                                                        <span>You reported</span>
                                                        <strong>{formatMoney(item.amount, item.currency)}</strong>
                                                        <span>paid to</span>
                                                        <strong>{item.toUserName}</strong>
                                                    </>
                                                ) : (
                                                    <>
                                                        <strong>{item.fromUserName}</strong>
                                                        <span>paid</span>
                                                        <strong>{formatMoney(item.amount, item.currency)}</strong>
                                                        <span>to</span>
                                                        <strong>{item.toUserName}</strong>
                                                    </>
                                                )}
                                            </div>
                                            {item.status === "PENDING" && item.outstandingBeforeConfirmation != null && (
                                                <div className="pending-payment-summary">
                                                    <div>
                                                        <span>Outstanding before confirmation</span>
                                                        <strong>{formatMoney(item.outstandingBeforeConfirmation, item.currency)}</strong>
                                                    </div>
                                                    <div>
                                                        <span>This payment</span>
                                                        <strong>{formatMoney(item.amount, item.currency)}</strong>
                                                    </div>
                                                    <div className="pending-payment-remaining">
                                                        <span>Remaining after confirmation</span>
                                                        <strong>{formatMoney(item.remainingAfterConfirmation, item.currency)}</strong>
                                                    </div>
                                                </div>
                                            )}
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
                                    max={action.availableAmount}
                                    step="0.01"
                                    value={amount}
                                    onChange={(event) => setAmount(event.target.value)}
                                    required
                                />
                            </label>
                            {action.availableAmount < Number(action.debt.amount) && (
                                <p className="pending-amount-hint">
                                    {formatMoney(
                                        Number(action.debt.amount) - action.availableAmount,
                                        action.debt.currency
                                    )} is already awaiting confirmation.
                                </p>
                            )}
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

                    {action?.type === "details" && (
                        <section className="balance-details-panel">
                            <div className="balance-details-header">
                                <div>
                                    <p className="transaction-modal-eyebrow">Balance details</p>
                                    <h3>
                                        {action.debt.fromUserName} owes {action.debt.toUserName}
                                    </h3>
                                    <strong>
                                        {formatMoney(action.debt.amount, action.debt.currency)} remaining
                                    </strong>
                                </div>
                                <button type="button" onClick={() => setAction(null)}>Back</button>
                            </div>

                            <p className="balance-details-explanation">
                                This balance is calculated from all trip expenses and confirmed payments,
                                then simplified across all members. The items below affected either person's
                                trip balance; they are not a one-to-one allocation of this debt.
                            </p>

                            {detailsLoading ? (
                                <div className="balance-message">Loading balance details…</div>
                            ) : detailsError ? (
                                <div className="balance-message balance-error">{detailsError}</div>
                            ) : balanceDetails && (
                                <>
                                    <div className="balance-detail-section">
                                        <h4>Related expenses</h4>
                                        {balanceDetails.transactions.length === 0 ? (
                                            <p className="balance-detail-empty">No related split expenses.</p>
                                        ) : balanceDetails.transactions.map((transaction) => (
                                            <article
                                                className="balance-activity-card"
                                                key={transaction.transactionId}
                                            >
                                                <div className="balance-activity-topline">
                                                    <span>Transaction #{transaction.transactionId}</span>
                                                    <strong>{formatMoney(transaction.amount, transaction.currency)}</strong>
                                                </div>
                                                <h5>{transaction.category} · {transaction.description}</h5>
                                                <p>
                                                    Paid by <strong>{transaction.paidByUserName}</strong>
                                                    {" · "}{formatDate(transaction.transactionDate)}
                                                    {" · "}{transaction.splitType}
                                                </p>
                                                <div className="balance-participant-list">
                                                    {transaction.participants.map((participant) => (
                                                        <span key={participant.userId}>
                                                            {participant.userName}: {formatMoney(
                                                                participant.shareAmount,
                                                                transaction.currency
                                                            )}
                                                        </span>
                                                    ))}
                                                </div>
                                            </article>
                                        ))}
                                    </div>

                                    <div className="balance-detail-section">
                                        <h4>Confirmed payments affecting either member</h4>
                                        {balanceDetails.confirmedPayments.length === 0 ? (
                                            <p className="balance-detail-empty">No confirmed payments yet.</p>
                                        ) : balanceDetails.confirmedPayments.map((payment) => (
                                            <article
                                                className="balance-activity-card confirmed-activity"
                                                key={payment.paymentId}
                                            >
                                                <div className="balance-activity-topline">
                                                    <span>Payment #{payment.paymentId}</span>
                                                    <strong>− {formatMoney(payment.amount, payment.currency)}</strong>
                                                </div>
                                                <h5>{payment.fromUserName} paid {payment.toUserName}</h5>
                                                <p>Confirmed {formatDate(payment.confirmedAt)}</p>
                                                {payment.note && <p className="payment-note">Note: {payment.note}</p>}
                                            </article>
                                        ))}
                                    </div>
                                </>
                            )}
                        </section>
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
