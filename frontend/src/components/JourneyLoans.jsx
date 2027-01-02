import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/language";
import { loanRequest } from "../services/loanService";
import { formatMoney } from "../utils/money";
import { activity, relationship } from "../utils/loanReport";
import BalanceAvatar from "./BalanceAvatar";
import MoneyInput from "./MoneyInput";
import "../styles/JourneyLoans.css";

function localMinute() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function ConfirmableEntry({ entry, viewerId, disabled, pending, onDecision }) {
    return <>
        <span className={`loan-status status-${entry.status.toLowerCase()}`}>{t(entry.status)}</span>
        <ul className="loan-activity">{activity(entry).map((line) => <li key={line}>{line}</li>)}</ul>
        {entry.status === "PENDING" && entry.createdBy.id !== viewerId && <div className="loan-actions">
            <button type="button" disabled={disabled} aria-busy={pending === "confirm-" + entry.id} data-pending={pending === "confirm-" + entry.id} onClick={() => onDecision(entry.id, true)}>{t("Confirm transfer")}</button>
            <button type="button" disabled={disabled} aria-busy={pending === "reject-" + entry.id} data-pending={pending === "reject-" + entry.id} onClick={() => onDecision(entry.id, false)}>{t("Reject")}</button>
        </div>}
    </>;
}

export default function JourneyLoans({ journeyId, participants, defaultCurrency, loanState, focusLoanId, visibleLoans }) {
    const { book, error: loadError, refresh } = loanState;
    const loans = book && (visibleLoans ?? book.loans);
    const [form, setForm] = useState(null);
    const [pending, setPending] = useState(null);
    const busy = pending !== null;
    const [error, setError] = useState("");
    const [feedback, setFeedback] = useState("");
    const working = useRef(false);
    const formElement = useRef(null);
    const focusedCard = useRef(null);
    useEffect(() => {
        if (!book || !focusedCard.current) return;
        focusedCard.current.open = true;
        focusedCard.current.scrollIntoView({ block: "nearest" });
    }, [book, focusLoanId]);
    const formOpen = form !== null;
    useEffect(() => {
        if (formOpen) formElement.current?.querySelector("select, input")?.focus();
    }, [formOpen]);
    const people = (participants ?? []).filter(({ userId }) => userId !== book?.viewerId);

    function openForm(loan = null) {
        setError("");
        setForm({
            loan, otherUserId: "", lending: true, currency: loan?.currency ?? defaultCurrency ?? "USD",
            amount: "", note: "", date: localMinute(), requestId: globalThis.crypto.randomUUID(),
        });
    }

    function update(field, value) {
        setForm((previous) => ({ ...previous, [field]: value, requestId: globalThis.crypto.randomUUID() }));
    }

    async function submit(key, path, data, message) {
        if (working.current) return;
        working.current = true;
        setPending(key);
        setError("");
        setFeedback("");
        try {
            await loanRequest(journeyId, path, data);
            setForm(null);
            setFeedback(t(message));
            refresh();
        } catch (failure) {
            setError(failure.message);
        } finally {
            working.current = false;
            setPending(null);
        }
    }

    function submitForm(event) {
        event.preventDefault();
        const transfer = {
            amount: form.amount, note: form.note.trim(), requestId: form.requestId,
            transferredAt: new Date(form.date).toISOString(),
        };
        if (form.loan) {
            void submit("form", `/${form.loan.principal.id}/repayments`, transfer, "Request sent for confirmation.");
        } else {
            void submit("form", "", { otherUserId: Number(form.otherUserId), lending: form.lending,
                currency: form.currency, transfer }, "Request sent for confirmation.");
        }
    }

    function decide(entryId, accept) {
        void submit(`${accept ? "confirm" : "reject"}-${entryId}`, `/entries/${entryId}/decision`, { accept }, accept ? "Transfer confirmed." : "Transfer rejected.");
    }

    return <section className="journey-loans" aria-label={t("Loans")}>
        <div className="loan-heading">
            <div><h3>{t("Loans")}</h3><p>{t("Only you and the other participant can see these loans.")}</p></div>
            <div className="loan-actions">
                <button type="button" disabled={busy} onClick={refresh}>{t("Refresh")}</button>
                <button type="button" disabled={busy || !book || !people.length} onClick={() => openForm()}>{t("Record loan")}</button>
            </div>
        </div>
        {error && <p role="alert">{error}</p>}
        {feedback && <p role="status">{feedback}</p>}
        {loadError && <p role="alert">{loadError}</p>}
        {!book && !loadError && <p role="status">{t("Loading loans…")}</p>}
        {form && book && <form ref={formElement} className="loan-form" onSubmit={submitForm}>
            <h4>{t(form.loan ? "Record repayment" : "Record loan")}</h4>
            {form.loan && <p>{relationship(form.loan)} · {formatMoney(form.loan.remaining, form.currency)}</p>}
            <fieldset disabled={busy}>
                {!form.loan && <>
                    <label>{t("Your role")}
                        <select value={String(form.lending)} onChange={(event) => update("lending", event.target.value === "true")}>
                            <option value="true">{t("I lent money")}</option>
                            <option value="false">{t("I borrowed money")}</option>
                        </select>
                    </label>
                    <label>{t(form.lending ? "Borrower" : "Lender")}
                        <select required value={form.otherUserId} onChange={(event) => update("otherUserId", event.target.value)}>
                            <option value="">{t("Select a participant")}</option>
                            {people.map((person) => <option key={person.userId} value={person.userId}>{person.firstName} {person.lastName}</option>)}
                        </select>
                    </label>
                    <label>{t("Currency")}
                        <select required value={form.currency} onChange={(event) => {
                            const currency = event.target.value;
                            setForm((previous) => ({ ...previous, currency, amount: "", requestId: globalThis.crypto.randomUUID() }));
                        }}>
                            {book.currencies.map((currency) => <option key={currency}>{currency}</option>)}
                        </select>
                    </label>
                </>}
                <label>{t("Amount")}
                    <MoneyInput required currency={form.currency} value={form.amount}
                        min={0.01} max={form.loan?.remaining ?? 9999999999999.99}
                        onChange={(event) => update("amount", event.target.value)} />
                </label>
                <label>{t("Money transferred")}
                    <input required type="datetime-local" value={form.date} max={localMinute()}
                        onChange={(event) => update("date", event.target.value)} />
                </label>
                <label>{t("Note")}
                    <textarea maxLength={500} value={form.note} onChange={(event) => update("note", event.target.value)} />
                </label>
            </fieldset>
            <div className="loan-actions">
                <button disabled={busy} aria-busy={pending === "form"} data-pending={pending === "form"} type="submit">{t("Send for confirmation")}</button>
                <button disabled={busy} type="button" onClick={() => setForm(null)}>{t("Cancel")}</button>
            </div>
        </form>}
        {loans?.length === 0 && <p>{t("No loans recorded.")}</p>}
        {loans?.map((loan) => <details className="loan-card" key={loan.principal.id}
            ref={loan.principal.id === focusLoanId ? focusedCard : null}>
            <summary>
                <span><strong className="loan-participant-pair">
                    <span className="balance-participant-label">
                        <BalanceAvatar journeyId={journeyId} userId={loan.borrower.id} name={loan.borrower.name} tone="out" compact />
                        {loan.borrower.name}
                    </span>
                    <span>{t("borrows from")}</span>
                    <span className="balance-participant-label">
                        <BalanceAvatar journeyId={journeyId} userId={loan.lender.id} name={loan.lender.name} tone="in" compact />
                        {loan.lender.name}
                    </span>
                </strong><small>{t(loan.remaining === 0 ? "Paid in full" : loan.principal.status)}</small></span>
                <span>{t(loan.remaining == null ? "Principal" : "Remaining loan balance")}
                    <strong>{formatMoney(loan.remaining ?? loan.principal.amount, loan.currency)}</strong>
                </span>
            </summary>
            <div className="loan-card-content">
                <p>{t("Principal")} <strong>{formatMoney(loan.principal.amount, loan.currency)}</strong>
                    {" · "}{t("Confirmed repayments")} <strong>{formatMoney(loan.repaid, loan.currency)}</strong></p>
                <ConfirmableEntry entry={loan.principal} viewerId={book.viewerId} disabled={busy} pending={pending} onDecision={decide} />
                {loan.remaining > 0 && <button type="button" disabled={busy} onClick={() => openForm(loan)}>{t("Record repayment")}</button>}
                {loan.repayments.length > 0 && <h4>{t("Repayment history")}</h4>}
                {loan.repayments.map((entry) => <div className="loan-repayment" key={entry.id}>
                    <strong>{formatMoney(entry.amount, loan.currency)}</strong>{" "}
                    <ConfirmableEntry entry={entry} viewerId={book.viewerId} disabled={busy} pending={pending} onDecision={decide} />
                </div>)}
            </div>
        </details>)}
    </section>;
}
