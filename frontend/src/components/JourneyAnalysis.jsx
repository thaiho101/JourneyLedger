import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getLocale, t } from "../i18n/language";
import { getSettlements } from "../services/settlementService";
import { summarizeJourney } from "../utils/journeyAnalysis";
import { formatMoney } from "../utils/money";
import "../styles/JourneyAnalysis.css";

const palette = ["#176da5", "#34887f", "#ab5628", "#7758a8", "#ac366b", "#476286"];

function CostChart({ rows, total, money }) {
    let end = 0;
    const slices = [];
    for (const row of rows.filter(({ amount }) => amount > 0)) {
        const start = end;
        end += row.amount / total * 100;
        slices.push({ ...row, color: palette[slices.length % palette.length], start, end });
    }
    const background = slices.length
        ? `conic-gradient(${slices.map(({ color, start, end }) => `${color} ${start}% ${end}%`).join(", ")})`
        : undefined;
    const percent = new Intl.NumberFormat(getLocale(), { style: "percent", maximumFractionDigits: 1 });
    return (
        <div className="analysis-chart-content">
            <div className="analysis-ring" style={{ background }} aria-hidden="true">
                <div>{t("Trip total")}<strong>{money(total)}</strong></div>
            </div>
            {slices.length > 0 ? <ul>
                {slices.map(({ id, label, amount, color }) => (
                    <li key={id}><i style={{ background: color }} aria-hidden="true" />
                        <span><b>{label}</b><small>{money(amount)} · {percent.format(amount / total)}</small></span>
                    </li>
                ))}
            </ul> : <p>{t("No expenses in this currency.")}</p>}
        </div>
    );
}

export default function JourneyAnalysis({
    journeyId, journeyName, transactions, participants, currentUserId, defaultCurrency,
    journeyBalance, balanceLoading, balanceError, onClose,
}) {
    const dialog = useRef(null);
    const [selectedCurrency, setCurrency] = useState(defaultCurrency);
    const [chartMode, setChartMode] = useState("person");
    const [payments, setPayments] = useState(null);
    const [paymentError, setPaymentError] = useState(false);
    const [attempt, retry] = useState(0);
    const debts = journeyBalance?.directPayments;
    const currencies = [...new Set([
        defaultCurrency, ...transactions.map((item) => item.currency),
        ...(payments ?? []).map((item) => item.currency), ...(debts ?? []).map((item) => item.currency),
    ].filter(Boolean))].sort();
    const currency = currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0];
    const report = summarizeJourney({
        transactions, participants, currency, settlements: payments ?? [], directPayments: debts ?? [],
    });
    const mine = currentUserId == null ? null : report.people.find(({ id }) => id === currentUserId);
    const money = (amount) => currency ? formatMoney(amount / 100, currency) : "—";
    const canShowDebt = Array.isArray(debts) && !balanceError && !balanceLoading;
    const name = (person) => person.id === currentUserId ? `${person.name} · ${t("You")}`
        : person.name || t(person.id == null ? "Unassigned expense" : "Former participant");

    useEffect(() => {
        if (!dialog.current.open) dialog.current.showModal();
    }, []);

    useEffect(() => {
        let active = true;
        getSettlements(journeyId).then((data) => {
            if (active) setPayments(data ?? []);
        }).catch(() => {
            if (active) setPaymentError(true);
        });
        return () => { active = false; };
    }, [journeyId, attempt]);

    const rows = chartMode === "person"
        ? report.people.map((person) => ({ id: person.id, label: name(person), amount: person.cost }))
        : [...report.categories].map(([id, amount]) => ({
            id, label: t(id === "FOOD" ? "Food & Drinks" : id[0] + id.slice(1).toLowerCase()), amount,
        }));

    const members = report.people.filter((person) => person.id != null || person.expenses.length
        || person.paid || person.sent || person.received || person.owes || person.due
        || person.pendingSent || person.pendingReceived);
    const columns = ["Member", "Share of expenses", "Still owes", "Still to receive"];
    const balanceAmount = (amount) => canShowDebt && amount ? money(amount) : "—";
    const cashFlow = (person) => [
        ["Paid at purchase", person.paid],
        ["Repaid to others", payments && person.sent],
        ["Received back", payments && person.received],
        ["Net money paid", payments && (person.paid + person.sent - person.received)],
    ];

    return createPortal(
        <dialog className="journey-analysis" aria-labelledby="analysis-title" ref={dialog} onClose={onClose}>
            <header className="analysis-heading">
                <div><p>JourneyLedger / {journeyName}</p><h2 id="analysis-title">{t("Trip analysis")}</h2></div>
                <div className="analysis-heading-tools">
                    <label className="analysis-currency">
                        <select aria-label={t("Currency")} value={currency ?? ""} onChange={(event) => setCurrency(event.target.value)} disabled={!currency}>
                            {currencies.map((code) => <option key={code}>{code}</option>)}
                        </select>
                    </label>
                    <button type="button" className="analysis-close" aria-label={t("Close")} onClick={() => dialog.current.close()}>×</button>
                </div>
            </header>
            <div className="analysis-body">
                <section className="analysis-metrics" aria-label={t("Summary")}>
                    <div className="analysis-total">{t("Trip total")}<strong>{money(report.total)}</strong></div>
                    <div className="analysis-yours">{t("Your share of expenses")}<strong>{mine ? money(mine.cost) : "—"}</strong></div>
                    <div className="analysis-debt">
                        {t("Your direct balances")}
                        <div className="analysis-debt-values">
                            <span>{t("Still owes")}<strong>{canShowDebt && mine ? money(mine.owes) : "—"}</strong></span>
                            <span>{t("Still to receive")}<strong>{canShowDebt && mine ? money(mine.due) : "—"}</strong></span>
                        </div>
                    </div>
                </section>
                {balanceError && <p role="status">{t("Direct balances could not be loaded.")}</p>}
                <div className="analysis-columns">
                    <section className="analysis-panel">
                        <h3>{t("Expense breakdown")}</h3>
                        <div className="analysis-chart-tabs" role="group" aria-label={t("Expense breakdown")}>
                            <button type="button" aria-pressed={chartMode === "person"} onClick={() => setChartMode("person")}>{t("By person")}</button>
                            <button type="button" aria-pressed={chartMode === "category"} onClick={() => setChartMode("category")}>{t("By category")}</button>
                        </div>
                        <CostChart rows={rows} total={report.total} money={money} />
                    </section>
                    <section className="analysis-panel">
                        <h3>{t("Member expenses")}</h3>
                        <p className="analysis-context">{t("Direct balances after confirmed payments")}</p>
                        {paymentError ? <p role="alert">{t("Payment history could not be loaded.")}{" "}
                            <button type="button" onClick={() => { setPaymentError(false); retry(attempt + 1); }}>{t("Try again")}</button>
                        </p> : !payments && <p role="status">{t("Loading payment history…")}</p>}
                        <div className="analysis-member-columns" aria-hidden="true">
                            {columns.map((label) => <span key={label}>{t(label)}</span>)}
                        </div>
                        {members.map((person, index) => (
                            <details key={person.id ?? "unassigned"} className="analysis-member" data-current={person === mine}>
                                <summary className="analysis-member-columns">
                                    <span className="analysis-member-name">
                                        <span className="analysis-member-avatar" style={{ background: palette[index % palette.length] }} aria-hidden="true">{name(person).slice(0, 1).toUpperCase()}</span>
                                        <b>{name(person)}</b>
                                    </span>
                                    {[money(person.cost), balanceAmount(person.owes), balanceAmount(person.due)].map((value, index) => (
                                        <span key={columns[index + 1]}>
                                            <span className="analysis-cell-label">{t(columns[index + 1])} </span>
                                            <strong>{value}</strong>
                                        </span>
                                    ))}
                                </summary>
                                <div className="analysis-member-values">
                                    {cashFlow(person).map(([label, amount]) => (
                                        <div key={label}><span>{t(label)}</span><strong>{amount == null ? "—" : money(amount)}</strong></div>
                                    ))}
                                    {person.pendingSent > 0 && <div><span>{t("Outgoing payment pending")}</span><strong>{money(person.pendingSent)}</strong></div>}
                                    {person.pendingReceived > 0 && <div><span>{t("Incoming payment pending")}</span><strong>{money(person.pendingReceived)}</strong></div>}
                                </div>
                                {person.expenses.length > 0 && <ul className="analysis-expenses">
                                    {person.expenses.map((expense) => <li key={expense.id}>
                                        <span>{expense.description || t("Expense")}</span><strong>{money(expense.amount)}</strong>
                                    </li>)}
                                </ul>}
                            </details>
                        ))}
                    </section>
                </div>
                {mine && <section className="analysis-personal">
                    <h3>{t("Your details")}</h3>
                    <dl>
                        {cashFlow(mine).map(([label, amount]) => (
                            <div key={label}><dt>{t(label)}</dt><dd>{amount == null ? "—" : money(amount)}</dd></div>
                        ))}
                    </dl>
                </section>}
            </div>
        </dialog>, document.body,
    );
}
