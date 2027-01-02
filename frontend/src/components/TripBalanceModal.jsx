import usePendingAction from "../hooks/usePendingAction";
import { getLocale, t } from "../i18n/language";
import JourneyLoans from "./JourneyLoans";
import { useJourneyLoans } from "../hooks/useJourneyLoans";
import { loanReportSection } from "../utils/loanReport";
import { combineLoanBalances } from "../utils/loanBalances";
import MoneyInput from "./MoneyInput";
import { FiArrowRight, FiChevronDown, FiCheckCircle, FiClock, FiMinusCircle, FiXCircle } from "react-icons/fi";
import BalanceAvatar from "./BalanceAvatar";
import BalanceReport from "./BalanceReport";
import PersonBalance from "./PersonBalance";
import { formatMoney } from "../utils/money";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    cancelSettlement,
    confirmSettlement,
    createSettlement,
    getCurrentUser,
    getBalanceDetails,
    getSettlements,
    rejectSettlement,
} from "../services/settlementService";

const statusIcons = { PENDING: FiClock, CONFIRMED: FiCheckCircle, REJECTED: FiXCircle, CANCELLED: FiMinusCircle };

const responseActions = {
    CONFIRMED: "Confirmed receipt",
    REJECTED: "Rejected the payment",
    CANCELLED: "Cancelled the payment",
};

function PaymentHistoryEvent({ journeyId, userId, name, action, date, icon: Icon, status }) {
    return (
        <li className="payment-history-event" data-status={status}>
            <Icon className="payment-history-event-icon" aria-hidden="true" />
            <div>
                <div className="payment-history-event-description">
                    {name && <span className="balance-participant-label">
                        <BalanceAvatar journeyId={journeyId} userId={userId} name={name} compact />
                        <strong>{name}</strong>
                    </span>}
                    <span>{t(action)}</span>
                </div>
                {date && <time dateTime={date}>{formatDate(date)}</time>}
            </div>
        </li>
    );
}

function PaymentHistoryDetails({ payment, journeyId }) {
    const recordedAt = payment.createdAt || payment.settledAt;
    const responseAction = responseActions[payment.status];
    const ResponseIcon = statusIcons[payment.status];
    const hasResponse = responseAction && (payment.respondedAt || payment.respondedByUserName);
    if (!recordedAt && !payment.createdByUserName && !hasResponse && !payment.rejectionReason) return null;

    return (
        <details className="payment-history-details">
            <summary><FiChevronDown aria-hidden="true" />{t("Payment details")}</summary>
            <ul>
                {(recordedAt || payment.createdByUserName) && <PaymentHistoryEvent
                    journeyId={journeyId} userId={payment.createdByUserId} name={payment.createdByUserName}
                    action="Recorded the payment" date={recordedAt} icon={FiClock} status="RECORDED" />}
                {hasResponse && <PaymentHistoryEvent
                    journeyId={journeyId} userId={payment.respondedByUserId} name={payment.respondedByUserName}
                    action={responseAction} date={payment.respondedAt} icon={ResponseIcon} status={payment.status} />}
            </ul>
            {payment.rejectionReason && <p className="rejection-note">{t("Reason:")}{" "}{payment.rejectionReason}</p>}
        </details>
    );
}

function PaymentParticipant({ journeyId, userId, name, label = name, tone }) {
    return <strong className={`balance-participant-label balance-tone-${tone}`}>
        <BalanceAvatar journeyId={journeyId} userId={userId} name={name} tone={tone} compact />
        {label}
    </strong>;
}

function PaymentStatus({ status }) {
    const Icon = statusIcons[status];
    return (
        <span className={`settlement-status status-${status.toLowerCase()}`}>
            {Icon && <Icon aria-hidden="true" />}
            {t(status)}
        </span>
    );
}

function PaymentAmount({ amount, currency, tone }) {
    return <strong className={`balance-tone-${Number(amount) === 0 ? "zero" : tone}`}>{formatMoney(amount, currency)}</strong>;
}

function formatDate(value) {
    if (!value) return "—";
    return new Intl.DateTimeFormat(getLocale(), {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

function TripBalanceModal({
    journeyId,
    onClose,
    journeyBalance,
    journeyName,
    participants,
    transactions,
    onTransaction,
    balanceLoading,
    balanceError,
    refreshBalance,
    initialTab = "balance",
    focusPaymentId = null,
    focusLoanId = null,
    defaultCurrency,
}) {
    const request = usePendingAction();
    const loanState = useJourneyLoans(journeyId);
    const loans = loanState.book?.loans ?? [];
    const waitingOnViewer = loans.reduce((count, loan) => count
        + [loan.principal, ...loan.repayments].filter((entry) =>
            entry.status === "PENDING" && entry.createdBy.id !== loanState.book.viewerId).length, 0);
    const [reportTarget, setReportTarget] = useState(null);
    const [activeTab, setActiveTab] = useState(initialTab === "history" || initialTab === "loans" ? initialTab : "balance");
    const [paymentMode, setPaymentMode] = useState("direct");
    const offsets = paymentMode === "offset";
    const debts = useMemo(() => (offsets ? journeyBalance?.offsetPayments : journeyBalance?.directPayments) ?? [],
        [journeyBalance, offsets]);
    const [selectedCurrency, setCurrencyFilter] = useState("");
    const [loanPair, setLoanPair] = useState(null);
    const pairLoans = loanPair ? loans.filter((loan) => loan.currency === loanPair.currency
        && loan.borrower.id === loanPair.fromUserId && loan.lender.id === loanPair.toUserId) : loans;
    const [historyFrom, setHistoryFrom] = useState("");
    const [historyTo, setHistoryTo] = useState("");
    const [currentUser, setCurrentUser] = useState(null);
    const [settlements, setSettlements] = useState([]);
    const [historyLoading, setHistoryLoading] = useState(true);
    const [historyError, setHistoryError] = useState("");
    const [action, setAction] = useState(null);
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [reason, setReason] = useState("");
    const submitting = request.pending !== null;
    const [balanceDetails, setBalanceDetails] = useState(null);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [detailsError, setDetailsError] = useState("");
    const detailsRequest = useRef(0);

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
            setHistoryError(error.message || t("Payment history could not be loaded."));
        } finally {
            setHistoryLoading(false);
        }
    }, [journeyId]);

    useEffect(() => {
        let active = true;
        getCurrentUser().then((user) => {
            if (active) setCurrentUser(user);
        }).catch(() => {});
        getSettlements(journeyId).then((data) => {
            if (active) setSettlements(data || []);
        }).catch((error) => {
            if (active) setHistoryError(error.message || t("Payment history could not be loaded."));
        }).finally(() => {
            if (active) setHistoryLoading(false);
        });
        return () => { active = false; };
    }, [journeyId]);

    const directBalances = combineLoanBalances(journeyBalance?.directPayments ?? [], loans);
    const displayDebts = offsets ? debts : directBalances;
    const currencyOptions = [...new Set(
        (activeTab === "history" ? settlements : [...displayDebts, ...loans]).map((item) => item.currency)
    )].sort();
    const currencyFilter = currencyOptions.length > 1 && currencyOptions.includes(selectedCurrency) ? selectedCurrency : "";
    const loanReport = loanReportSection((activeTab === "loans" ? pairLoans : loans)
        .filter((loan) => !currencyFilter || loan.currency === currencyFilter));
    const visibleDebts = displayDebts.filter((debt) => !currencyFilter || debt.currency === currencyFilter);
    const visibleHistory = settlements.filter((item) => {
        const date = (item.createdAt || item.settledAt || "").slice(0, 10);
        return (!currencyFilter || item.currency === currencyFilter)
            && (!historyFrom || date >= historyFrom) && (!historyTo || date <= historyTo);
    });
    const reportFilters = [
        currencyFilter || "All currencies",
        activeTab === "history" && historyFrom ? t("From {date}", { date: historyFrom }) : "",
        activeTab === "history" && historyTo ? t("Through {date}", { date: historyTo }) : "",
    ].filter(Boolean).join(" · ");

    const pendingForCurrentUser = useMemo(
        () => settlements.filter(
            (item) =>
                item.status === "PENDING" &&
                item.toUserId === currentUserId
        ).length,
        [settlements, currentUserId]
    );

    useEffect(() => {
        if (activeTab !== "history" || historyLoading || focusPaymentId == null) return;
        document.getElementById(`payment-history-${focusPaymentId}`)?.scrollIntoView({ block: "nearest" });
    }, [activeTab, focusPaymentId, historyLoading, settlements]);


    function getAvailableDebtAmount(debt) {
        return Number(debt.availableAmount);
    }

    function paymentAllocation(path, names, value, currency) {
        return (
            <div className="balance-allocation">
                <strong>{t("Debts covered by this payment")}</strong>
                <ul>
                    {path.slice(1).map((id, index) => (
                        <li key={id}>{names[index]} → {names[index + 1]} · {formatMoney(value, currency)}</li>
                    ))}
                </ul>
            </div>
        );
    }

    function beginRecord(debt) {
        const availableAmount = getAvailableDebtAmount(debt);
        setAction({ type: "record", debt, availableAmount, requestId: crypto.randomUUID() });
        setAmount(String(availableAmount));
        setNote("");
        setReason("");
    }

    function beginReject(settlement) {
        setAction({ type: "reject", settlement });
        setReason("");
    }

    async function showBalanceDetails(debt) {
        const requestId = ++detailsRequest.current;
        if (debt.debtPath.length > 2) {
            setAction({ type: "allocation", debt });
            return;
        }
        try {
            setAction({ type: "details", debt });
            setBalanceDetails(null);
            setDetailsError("");
            setDetailsLoading(true);
            const details = await getBalanceDetails(journeyId, debt);
            if (detailsRequest.current === requestId) setBalanceDetails(details);
        } catch (error) {
            if (detailsRequest.current === requestId) {
                setDetailsError(error.message || t("Balance details could not be loaded."));
            }
        } finally {
            if (detailsRequest.current === requestId) setDetailsLoading(false);
        }
    }

    async function finishAction(key, callback, successMessage) {
        if (!request.start(key)) return;
        try {
            await callback();
            window.dispatchEvent(new Event("journey-notifications-changed"));
            await Promise.all([refreshBalance(), loadHistory()]);
            setAction(null);
            alert(`✅ ${successMessage}`);
        } catch (error) {
            await Promise.all([refreshBalance(), loadHistory()]);
            alert(`❗ ${error.message || t("Payment action failed")}`);
        } finally {
            request.finish();
        }
    }

    function submitRecord(event) {
        event.preventDefault();
        const paymentAmount = Number(amount);
        const debt = action.debt;

        if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
            alert(t("❗ Enter an amount greater than zero."));
            return;
        }

        if (paymentAmount > action.availableAmount) {
            alert(t("❗ Payment cannot exceed the balance available after pending payments."));
            return;
        }

        finishAction(
            "record",
            () => createSettlement(journeyId, {
                fromUserId: debt.fromUserId,
                toUserId: debt.toUserId,
                amount: paymentAmount,
                debtPath: debt.debtPath,
                requestId: action.requestId,
                currency: debt.currency,
                note: note.trim() || null,
            }),
            t("Payment recorded and sent for confirmation.")
        );
    }

    function submitReject(event) {
        event.preventDefault();
        if (!reason.trim()) {
            alert(t("❗ Please explain why the payment is being rejected."));
            return;
        }

        finishAction(
            "reject",
            () => rejectSettlement(
                journeyId,
                action.settlement.id,
                reason.trim()
            ),
            t("Payment rejected.")
        );
    }

    const showingDetails = action?.type === "details" || action?.type === "allocation";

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
                    showingDetails ? "balance-details-open" : ""
                }`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="balance-modal-title"
            >
                <div className="transaction-modal-header">
                    <div>
                        <p className="transaction-modal-eyebrow">{t("Trip balance")}</p>
                        <h2 id="balance-modal-title">{t("Who owes whom")}</h2>
                    </div>
                    <div className="balance-header-actions">
                        <div ref={setReportTarget} />
                        <button
                            type="button"
                            className="transaction-modal-close"
                            onClick={onClose}
                            disabled={submitting}
                            aria-label={t("Close trip balance")}
                        >
                            ×
                        </button>
                    </div>
                </div>

                <div className="balance-tabs" role="tablist">
                    <button
                        type="button"
                        className={activeTab === "balance" ? "active" : ""}
                        onClick={() => { setActiveTab("balance"); setCurrencyFilter(""); setAction(null); }}
                    >{t("Current balance")}</button>
                    <button
                        type="button"
                        className={activeTab === "history" ? "active" : ""}
                        onClick={() => { setActiveTab("history"); setCurrencyFilter(""); setAction(null); }}
                    >{t("Payment history")}{pendingForCurrentUser > 0 && (
                            <span className="pending-count">{pendingForCurrentUser}</span>
                        )}
                    </button>
                    <button type="button" className={activeTab === "person" ? "active" : ""}
                        onClick={() => { setActiveTab("person"); setAction(null); }}>{t("By person")}</button>
                    <button type="button" className={activeTab === "loans" ? "active" : ""}
                        onClick={() => { setLoanPair(null); setActiveTab("loans"); setCurrencyFilter(""); setAction(null); }}>
                        {t("Loans")}{waitingOnViewer > 0 && <span className="pending-count">{waitingOnViewer}</span>}
                    </button>
                </div>

                <div className="balance-modal-body settlement-modal-body" hidden={showingDetails}>
                    {(activeTab === "balance" || activeTab === "history") && (
                        <div className="balance-report-filters">
                            {activeTab === "balance" && <div className="balance-payment-modes" role="group" aria-label={t("Payment options")}>
                                <button type="button" aria-pressed={!offsets} onClick={() => { setPaymentMode("direct"); setAction(null); }}>{t("Pay directly")}</button>
                                <button type="button" aria-pressed={offsets} onClick={() => { setPaymentMode("offset"); setAction(null); }}>{t("Offset suggestions")}</button>
                            </div>}
                            {activeTab === "history" && <div className="balance-history-date-filters">
                                <label><span>{t("From")}</span><input type="date" value={historyFrom} max={historyTo || undefined}
                                    onChange={(event) => setHistoryFrom(event.target.value)} /></label>
                                <label><span>{t("To")}</span><input type="date" value={historyTo} min={historyFrom || undefined}
                                    onChange={(event) => setHistoryTo(event.target.value)} /></label>
                            </div>}
                            {currencyOptions.length > 1 && <label className="balance-currency-filter"><span>{t("Currency")}</span>
                                <select value={currencyFilter} onChange={(event) => setCurrencyFilter(event.target.value)}>
                                    <option value="">{t("All currencies")}</option>
                                    {currencyOptions.map((currency) => <option key={currency}>{currency}</option>)}
                                </select>
                            </label>}
                        </div>
                    )}
                    {activeTab === "balance" && !balanceLoading && !balanceError && (
                        <BalanceReport headerTarget={reportTarget} journeyName={journeyName} title={offsets ? t("Offset suggestions") : t("Direct balances")} scope={reportFilters}
                            sections={loanReport.rows.length ? [loanReport] : []}
                            headers={(offsets ? ["Still owes", "Will receive", "Amount"]
                                : ["Still owes", "Will receive", "Expense balance", "Loan balance", "Amount"]).map((label) => t(label))}
                            rows={visibleDebts.map((debt) => [debt.fromUserName, debt.toUserName,
                                ...(offsets ? [] : [formatMoney(debt.expense / 100, debt.currency), formatMoney(debt.loan / 100, debt.currency)]),
                                formatMoney(debt.amount, debt.currency)])} />
                    )}
                    {activeTab === "history" && !historyLoading && !historyError && (
                        <BalanceReport headerTarget={reportTarget} journeyName={journeyName} title={t("Payment history")} scope={reportFilters}
                            sections={loanReport.rows.length ? [{ ...loanReport, title: t("Loans · all dates") }] : []}
                            headers={["Date", "From", "To", "Amount", "Status", "Note"].map((label) => t(label))}
                            rows={visibleHistory.map((item) => [formatDate(item.createdAt || item.settledAt),
                                item.fromUserName, item.toUserName, formatMoney(item.amount, item.currency),
                                t(item.status), item.note || ""])} />
                    )}
                    {activeTab === "loans" && loanState.book && (
                        <BalanceReport headerTarget={reportTarget} journeyName={journeyName}
                            title={loanReport.title} headers={loanReport.headers} rows={loanReport.rows} />
                    )}
                    {activeTab === "loans" ? (
                        <>
                            {loanPair && <button type="button" onClick={() => setLoanPair(null)}>{t("Show all loans")}</button>}
                            <JourneyLoans journeyId={journeyId} participants={participants} visibleLoans={pairLoans}
                                defaultCurrency={defaultCurrency || "USD"} loanState={loanState} focusLoanId={focusLoanId} />
                        </>
                    ) : activeTab === "balance" ? (
                        <>
                            {!offsets && loanState.error && <p role="alert">{loanState.error}{" "}
                                <button type="button" onClick={loanState.refresh}>{t("Try again")}</button>
                            </p>}
                            {!offsets && !loanState.book && !loanState.error && <p role="status">{t("Loading loans…")}</p>}
                            <div className="balance-modal-summary">
                                <p>{offsets && t("Offset suggestions apply to shared expenses.")}</p>
                                {!balanceLoading && !balanceError && (offsets || loanState.book) && (
                                    <span className={`balance-status ${visibleDebts.length === 0 ? "settled" : "open"}`}>
                                        {visibleDebts.length === 0
                                            ? (offsets ? t("No offset suggestions") : t("All settled up"))
                                            : offsets ? t("{count} suggested options", { count: visibleDebts.length })
                                                : t(visibleDebts.length === 1 ? "{count} payment" : "{count} payments", { count: visibleDebts.length })}
                                    </span>
                                )}
                            </div>

                            {balanceLoading ? (
                                <div className="balance-message">{t("Calculating trip balances…")}</div>
                            ) : balanceError ? (
                                <div className="balance-message balance-error">
                                    <span>{balanceError}</span>
                                    <button type="button" onClick={refreshBalance}>{t("Try again")}</button>
                                </div>
                            ) : visibleDebts.length === 0 ? (
                                (offsets || loanState.book) && <div className="balance-empty">
                                    <span className="balance-empty-icon">✓</span>
                                    <div>
                                        <strong>{offsets ? t("No offset suggestions") : t("Everyone is settled up")}</strong>
                                        {!offsets && <p>{t("There are no outstanding payments for this journey.")}</p>}
                                    </div>
                                </div>
                            ) : (
                                <div className="debt-list">
                                    {visibleDebts.map((debt) => {
                                        const expenseDebt = offsets ? debt : debt.expenseDebt;
                                        return <article
                                            className="debt-row settlement-debt-row"
                                            key={debt.key ?? `${debt.debtPath.join("-")}-${debt.currency}`}
                                        >
                                            <div className="debt-person">
                                                <BalanceAvatar journeyId={journeyId} userId={debt.fromUserId} name={debt.fromUserName} tone="out" />
                                                <div><strong className="balance-tone-out">{debt.fromUserName}</strong><small className="expense-color">{offsets ? t("Suggested transfer") : t("Still owes")}</small></div>
                                            </div>
                                            <div className="debt-payment">
                                                <strong>{formatMoney(debt.amount, debt.currency)}</strong>
                                                <span aria-hidden="true">→</span>
                                                {!offsets && debt.loan > 0 && <small className="loan-balance-breakdown">
                                                    {t("Expense balance")} {formatMoney(debt.expense / 100, debt.currency)}
                                                    {" · "}{t("Loan balance")} {formatMoney(debt.loan / 100, debt.currency)}
                                                </small>}
                                            </div>
                                            <div className="debt-person debt-recipient">
                                                <BalanceAvatar journeyId={journeyId} userId={debt.toUserId} name={debt.toUserName} tone="in" />
                                                <div><strong className="balance-tone-in">{debt.toUserName}</strong><small className="deposit-color">{t("Will receive")}</small></div>
                                            </div>
                                            {offsets && <p className="balance-offset-note">{t("{payer} pays {recipient} on behalf of {member}.", {
                                                payer: debt.fromUserName, recipient: debt.toUserName, member: debt.pathNames[1],
                                            })}</p>}
                                            <div className="settlement-debt-actions">
                                                {expenseDebt && currentUserId === debt.fromUserId && getAvailableDebtAmount(expenseDebt) > 0 && (
                                                    <button
                                                        type="button"
                                                        className="record-payment-button"
                                                        disabled={submitting} onClick={() => beginRecord(expenseDebt)}
                                                    >{t(debt.loan ? "Record expense payment" : "Record payment")}</button>
                                                )}
                                                {expenseDebt && <button
                                                    type="button"
                                                    className="balance-details-button"
                                                    onClick={() => showBalanceDetails(expenseDebt)}
                                                >{t(debt.loan ? "Expense details" : "View details")} <FiArrowRight aria-hidden="true" /></button>}
                                                {debt.loan > 0 && <button type="button" className="balance-details-button"
                                                    onClick={() => { setLoanPair(debt); setAction(null); setCurrencyFilter(""); setActiveTab("loans"); }}>{t("View loans")} <FiArrowRight aria-hidden="true" /></button>}
                                            </div>
                                        </article>;
                                    })}
                                </div>
                            )}
                        </>
                    ) : activeTab === "person" ? (
                        historyLoading ? <div className="balance-message">{t("Loading activity…")}</div>
                            : historyError ? <div className="balance-message balance-error">{historyError}</div>
                                : <PersonBalance journeyId={journeyId} journeyName={journeyName} participants={participants} transactions={transactions}
                                    settlements={settlements} currentUserId={currentUserId} onTransaction={onTransaction}
                                    reportTarget={reportTarget} loans={loans} onLoans={() => {
                                        setLoanPair(null); setCurrencyFilter(""); setActiveTab("loans");
                                    }} />
                    ) : (
                        <div className="payment-history-panel">
                            <div className="payment-history-heading">
                                <div>
                                    <h3>{t("Payment history")}</h3>
                                    <p>{t("Payments stay here even when rejected or cancelled.")}</p>
                                </div>
                                <button type="button" onClick={loadHistory} disabled={historyLoading} aria-busy={historyLoading} data-pending={historyLoading}>{t("Refresh")}</button>
                            </div>

                            {historyLoading ? (
                                <div className="balance-message">{t("Loading payment history…")}</div>
                            ) : historyError ? (
                                <div className="balance-message balance-error">{historyError}</div>
                            ) : visibleHistory.length === 0 ? (
                                <div className="balance-empty"><div><strong>{t("No payments yet")}</strong><p>{t("Recorded payments will appear here.")}</p></div></div>
                            ) : (
                                <div className="payment-history-list">
                                    {visibleHistory.map((item) => {
                                        const paymentTone = item.status === "CANCELLED" || item.status === "REJECTED" ? "zero"
                                            : currentUserId === item.toUserId ? "in"
                                                : currentUserId === item.fromUserId ? "out" : "neutral";
                                        return (
                                            <article id={`payment-history-${item.id}`} className="payment-history-card" key={item.id}>
                                                <div className="payment-history-topline">
                                                    <PaymentStatus status={item.status} />
                                                    <small>{t("Payment #")}{item.id}</small>
                                                </div>
                                                <div className="payment-history-route">
                                                    {item.status === "PENDING" && currentUserId === item.toUserId ? (
                                                        <>
                                                            <PaymentParticipant journeyId={journeyId} userId={item.fromUserId} name={item.fromUserName} tone="out" />
                                                            <span>{t("says they paid you")}</span>
                                                            <BalanceAvatar journeyId={journeyId} userId={item.toUserId} name={item.toUserName} tone="in" compact />
                                                            <PaymentAmount amount={item.amount} currency={item.currency} tone={paymentTone} />
                                                        </>
                                                    ) : item.status === "PENDING" && currentUserId === item.fromUserId ? (
                                                        <>
                                                            <span><PaymentParticipant journeyId={journeyId} userId={item.fromUserId} name={item.fromUserName} label={t("You")} tone="out" />{" "}{t("reported")}</span>
                                                            <PaymentAmount amount={item.amount} currency={item.currency} tone={paymentTone} />
                                                            <span>{t("paid to")}</span>
                                                            <PaymentParticipant journeyId={journeyId} userId={item.toUserId} name={item.toUserName} tone="in" />
                                                        </>
                                                    ) : (
                                                        <>
                                                            <PaymentParticipant journeyId={journeyId} userId={item.fromUserId} name={item.fromUserName} tone="out" />
                                                            <span>{item.status === "CONFIRMED" ? t("paid") : t("reported a payment of")}</span>
                                                            <PaymentAmount amount={item.amount} currency={item.currency} tone={paymentTone} />
                                                            <span>{t("to")}</span>
                                                            <PaymentParticipant journeyId={journeyId} userId={item.toUserId} name={item.toUserName} tone="in" />
                                                        </>
                                                    )}
                                                </div>
                                                {item.status === "PENDING" && item.outstandingBeforeConfirmation != null && (
                                                    <div className="pending-payment-summary">
                                                        <div>
                                                            <span>{t("Outstanding before confirmation")}</span>
                                                            <PaymentAmount amount={item.outstandingBeforeConfirmation} currency={item.currency} tone="out" />
                                                        </div>
                                                        <div>
                                                            <span>{t("This payment")}</span>
                                                            <PaymentAmount amount={item.amount} currency={item.currency} tone={paymentTone} />
                                                        </div>
                                                        <div className="pending-payment-remaining">
                                                            <span>{t("Remaining after confirmation")}</span>
                                                            <PaymentAmount amount={item.remainingAfterConfirmation} currency={item.currency} tone="out" />
                                                        </div>
                                                    </div>
                                                )}
                                                {item.debtPath?.length > 2 && paymentAllocation(item.debtPath,
                                                    item.debtPath.map((id) => {
                                                        const member = participants.find((person) => person.userId === id);
                                                        return (id === item.fromUserId ? item.fromUserName : id === item.toUserId ? item.toUserName : null)
                                                            || (member && [member.firstName, member.lastName].filter(Boolean).join(" "))
                                                            || t("Former participant");
                                                    }), item.amount, item.currency)}
                                                {item.note && <p className="payment-note">{t("Note:")}{" "}{item.note}</p>}
                                                <PaymentHistoryDetails payment={item} journeyId={journeyId} />

                                                {item.status === "PENDING" && (currentUserId === item.fromUserId || currentUserId === item.toUserId) && (
                                                    <div className="payment-history-actions">
                                                        {currentUserId === item.toUserId && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="confirm-payment-button"
                                                                    disabled={submitting} aria-busy={request.pending === `confirm-${item.id}`} data-pending={request.pending === `confirm-${item.id}`}
                                                                    onClick={() => finishAction(
                                                                        `confirm-${item.id}`,
                                                                        () => confirmSettlement(journeyId, item.id),
                                                                        t("Payment confirmed.")
                                                                    )}
                                                                >
                                                                    <FiCheckCircle aria-hidden="true" />{" "}{t("Confirm received")}</button>
                                                                <button
                                                                    type="button"
                                                                    className="reject-payment-button"
                                                                    disabled={submitting} onClick={() => beginReject(item)}
                                                                >
                                                                    <FiXCircle aria-hidden="true" />{" "}{t("Reject")}</button>
                                                            </>
                                                        )}
                                                        {currentUserId === item.fromUserId && (
                                                            <button
                                                                type="button"
                                                                className="cancel-payment-button"
                                                                    disabled={submitting} aria-busy={request.pending === `cancel-${item.id}`} data-pending={request.pending === `cancel-${item.id}`}
                                                                onClick={() => {
                                                                    if (confirm(t("Cancel this pending payment record?"))) {
                                                                        finishAction(
                                                                            `cancel-${item.id}`,
                                                                            () => cancelSettlement(journeyId, item.id),
                                                                            t("Payment cancelled.")
                                                                        );
                                                                    }
                                                                }}
                                                            >
                                                                <FiMinusCircle aria-hidden="true" />{" "}{t("Cancel payment")}</button>
                                                        )}
                                                    </div>
                                                )}
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {action?.type === "record" && (
                        <form className="payment-action-panel" onSubmit={submitRecord}>
                            <div>
                                <p className="transaction-modal-eyebrow">{t("Record external payment")}</p>
                                <h3>{t("Pay")}{" "}{action.debt.toUserName}</h3>
                                <p>{t("This records cash, Zelle, Venmo, or another payment made outside Journey Ledger.")}</p>
                            </div>
                            <label>{t("Amount (")}{action.debt.currency})
                                <MoneyInput
                                    currency={action.debt.currency}
                                    min="0.01"
                                    max={action.availableAmount}
                                    value={amount}
                                    onChange={(event) => setAmount(event.target.value)}
                                    required
                                />
                            </label>
                            {action.debt.debtPath.length > 2 && Number(amount) > 0 &&
                                paymentAllocation(action.debt.debtPath, action.debt.pathNames, Number(amount), action.debt.currency)}
                            {action.availableAmount < Number(action.debt.amount) && (
                                <p className="pending-amount-hint">
                                    {formatMoney(
                                        Number(action.debt.amount) - action.availableAmount,
                                        action.debt.currency
                                    )}{" "}{t("is already awaiting confirmation.")}</p>
                            )}
                            <label>{t("Note (optional)")}<input
                                    type="text"
                                    maxLength="500"
                                    placeholder={t("Cash, Zelle, Venmo…")}
                                    value={note}
                                    onChange={(event) => setNote(event.target.value)}
                                />
                            </label>
                            <div className="payment-action-buttons">
                                <button type="button" onClick={() => setAction(null)} disabled={submitting}>{t("Back")}</button>
                                <button type="submit" className="save-button" disabled={submitting} aria-busy={request.pending === "record"} data-pending={request.pending === "record"}>
                                    {t("Record payment")}
                                </button>
                            </div>
                        </form>
                    )}

                    {action?.type === "reject" && (
                        <form className="payment-action-panel" onSubmit={submitReject}>
                            <div>
                                <p className="transaction-modal-eyebrow">{t("Reject payment")}</p>
                                <h3>{t("Payment #")}{action.settlement.id}</h3>
                                <p>{t("The payer will see this reason in Payment History.")}</p>
                            </div>
                            <label>{t("Reason")}<textarea
                                    maxLength="500"
                                    placeholder={t("For example: Payment not received")}
                                    value={reason}
                                    onChange={(event) => setReason(event.target.value)}
                                    required
                                />
                            </label>
                            <div className="payment-action-buttons">
                                <button type="button" onClick={() => setAction(null)} disabled={submitting}>{t("Back")}</button>
                                <button type="submit" className="reject-payment-button" disabled={submitting} aria-busy={request.pending === "reject"} data-pending={request.pending === "reject"}>
                                    {t("Reject payment")}
                                </button>
                            </div>
                        </form>
                    )}
                </div>

                {action?.type === "allocation" && (
                    <section className="balance-details-panel">
                        {paymentAllocation(action.debt.debtPath, action.debt.pathNames, action.debt.amount, action.debt.currency)}
                        <button type="button" onClick={() => setAction(null)}>{t("Back")}</button>
                    </section>
                )}

                {action?.type === "details" && (
                    <section className="balance-details-panel">
                        <div className="balance-details-header">
                            <div>
                                <p className="transaction-modal-eyebrow">{t("Balance details")}</p>
                                <h3>
                                    {action.debt.fromUserName}{" "}{t("owes")}{" "}{action.debt.toUserName}
                                </h3>
                                <strong>
                                    {formatMoney(action.debt.amount, action.debt.currency)}{" "}{t("remaining")}</strong>
                            </div>
                            <button type="button" onClick={() => setAction(null)}>{t("Back")}</button>
                        </div>

                        <p className="balance-details-explanation">{t("These expenses and confirmed payments affect the balance between these two people.")}</p>

                        {detailsLoading ? (
                            <div className="balance-message">{t("Loading balance details…")}</div>
                        ) : detailsError ? (
                            <div className="balance-message balance-error">{detailsError}</div>
                        ) : balanceDetails && (
                            <>
                                <div className="balance-detail-section">
                                    <h4>{t("Related expenses")}</h4>
                                    {balanceDetails.transactions.length === 0 ? (
                                        <p className="balance-detail-empty">{t("No related split expenses.")}</p>
                                    ) : balanceDetails.transactions.map((transaction) => (
                                        <article
                                            className="balance-activity-card"
                                            key={transaction.transactionId}
                                        >
                                            <div className="balance-activity-topline">
                                                <span>{t("Transaction #")}{transaction.transactionId}</span>
                                                <strong>{formatMoney(transaction.amount, transaction.currency)}</strong>
                                            </div>
                                            <h5>{transaction.category} · {transaction.description}</h5>
                                            <p>{t("Paid by")}{" "}<strong>{transaction.paidByUserName}</strong>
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
                                    <h4>{t("Confirmed payments affecting this balance")}</h4>
                                    {balanceDetails.confirmedPayments.length === 0 ? (
                                        <p className="balance-detail-empty">{t("No confirmed payments yet.")}</p>
                                    ) : balanceDetails.confirmedPayments.map((payment) => (
                                        <article
                                            className="balance-activity-card confirmed-activity"
                                            key={payment.paymentId}
                                        >
                                            <div className="balance-activity-topline">
                                                <span>{t("Payment #")}{payment.paymentId}</span>
                                                <strong>− {formatMoney(payment.amount, payment.currency)}</strong>
                                            </div>
                                            <h5>{payment.fromUserName}{" "}{t("paid")}{" "}{payment.toUserName}</h5>
                                            <p>{t("Confirmed")}{" "}{formatDate(payment.confirmedAt)}</p>
                                            {payment.note && <p className="payment-note">{t("Note:")}{" "}{payment.note}</p>}
                                        </article>
                                    ))}
                                </div>
                            </>
                        )}
                    </section>
                )}
            </section>
        </div>
    );
}

export default TripBalanceModal;
