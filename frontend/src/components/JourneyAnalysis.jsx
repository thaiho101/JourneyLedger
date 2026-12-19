import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getLocale, t } from "../i18n/language";
import { getSettlements } from "../services/settlementService";
import { summarizeJourney } from "../utils/journeyAnalysis";
import { formatMoney } from "../utils/money";
import { useJourneyLoans } from "../hooks/useJourneyLoans";
import { loanTotals } from "../utils/loanBalances";
import JourneyAvatar from "./JourneyAvatar";
import "../styles/JourneyAnalysis.css";

const palette = ["#78B5FF", "#59CBB9", "#B49AF5", "#FFB784", "#F28DB5", "#A6D977"];
const categoryName = (id) => t(id === "FOOD" ? "Food & Drinks" : id[0] + id.slice(1).toLowerCase());

function CostChart({ rows, total, money }) {
    const [selected, setSelected] = useState(null);
    const [lines, setLines] = useState([]);
    const chart = useRef(null);
    const positive = rows.filter(({ amount }) => amount > 0);
    const chartTotal = positive.reduce((sum, { amount }) => sum + amount, 0);
    let offset = 0;
    const slices = [];
    for (const row of positive) {
        const length = row.amount / chartTotal * 100;
        slices.push({ ...row, color: palette[slices.length % palette.length], start: offset, length });
        offset += length;
    }
    const geometry = slices.map(({ start, length }) => start + length / 2).join(",");

    useEffect(() => {
        const container = chart.current;
        if (!geometry) return;
        const update = () => {
            const ring = container.querySelector(".analysis-ring").getBoundingClientRect();
            const bounds = container.getBoundingClientRect();
            const dots = [...container.querySelectorAll(".analysis-legend-dot")];
            const radius = ring.width / 2;
            const centerX = ring.left - bounds.left + radius;
            const centerY = ring.top - bounds.top + radius;
            setLines(geometry.split(",").map((middle, index) => {
                const angle = Number(middle) / 100 * 2 * Math.PI;
                const dot = dots[index].getBoundingClientRect();
                const x = dot.left - bounds.left;
                const y = dot.top - bounds.top + dot.height / 2;
                const startX = centerX + radius * 0.86 * Math.sin(angle);
                const startY = centerY - radius * 0.86 * Math.cos(angle);
                return `${startX},${startY} ${x - 8},${y} ${x},${y}`;
            }));
        };
        const observer = new ResizeObserver(update);
        observer.observe(container);
        observer.observe(container.querySelector(".analysis-ring"));
        observer.observe(container.querySelector("ul"));
        return () => observer.disconnect();
    }, [geometry]);

    const percent = new Intl.NumberFormat(getLocale(), { style: "percent", maximumFractionDigits: 1 });
    const toggle = (id) => setSelected((current) => current?.id === id ? null : { id });
    return (
        <div className="analysis-chart-content" ref={chart}>
            <div className="analysis-ring">
                <svg viewBox="0 0 100 100" aria-hidden="true">
                    {slices.map(({ id, start, length, color }) => (
                        <circle key={id} cx="50" cy="50" r="43" pathLength="100"
                            stroke={color} strokeDasharray={`${length} ${100 - length}`} strokeDashoffset={-start}
                            opacity={selected && selected.id !== id ? 0.35 : 1} onClick={() => toggle(id)} />
                    ))}
                </svg>
                <div>{t("Trip total")}<strong>{money(total)}</strong></div>
            </div>
            {slices.length > 0 ? <ul>
                {slices.map(({ id, label, amount, color, treatCount }) => (
                    <li key={id}>
                        <button type="button" aria-pressed={Boolean(selected && selected.id === id)} onClick={() => toggle(id)}>
                            <i className="analysis-legend-dot" style={{ background: color }} aria-hidden="true" />
                            <span>
                                <b>{label}</b>
                                <small>
                                    <span className="analysis-amount">{money(amount)}</span> · {percent.format(amount / chartTotal)}
                                    {treatCount > 0 && <> · <span className="analysis-treat-count" title={t("Group treats")}>
                                        <span className="analysis-treat-label">{t("Group treats")} </span>
                                        <span aria-hidden="true">🎁</span> {treatCount} {t(treatCount === 1 ? "time" : "times")}
                                    </span></>}
                                </small>
                            </span>
                        </button>
                    </li>
                ))}
            </ul> : <p>{t("No expenses in this currency.")}</p>}
            {slices.length > 1 && slices.length <= 4 && <svg className="analysis-leaders" aria-hidden="true">
                {slices.map(({ id, color }, index) => <polyline key={id} points={lines[index]} stroke={color} />)}
            </svg>}
        </div>
    );
}

function MemberBreakdown({ person, money, nameForId }) {
    const unknown = t("Insufficient data");
    const contributions = [
        [t("Group treats"), person.treats],
        [t("Advances paid"), person.advances],
    ];
    return <div className="analysis-breakdown">
        {contributions.map(([label, records], index) => (
            <details key={label}>
                <summary><b>{index === 0 && <span aria-hidden="true">🎁 </span>}{label}</b>{" · "}{records.length} {t("transactions")}{" · "}
                    <span className="analysis-amount">{money(records.reduce((sum, item) => sum + item.amount, 0))}</span>
                    {index === 1 && person.advanceIncomplete && <small> · {unknown}</small>}
                </summary>
                <ul className="analysis-expenses">
                    {records.map((item) => <li key={item.id}>
                        <span>{item.description || t("Expense")}
                            {index === 1 && <small>{item.recipients?.map(({ id, amount }) =>
                                `${nameForId(id)}: ${money(amount)}`).join(" · ") ?? unknown}</small>}
                        </span>
                        <span className="analysis-amount">{money(item.amount)}</span>
                    </li>)}
                </ul>
            </details>
        ))}
        <details>
            <summary><b>{t("By category")}</b></summary>
            <ul className="analysis-expenses">
                {[...person.categories].map(([category, amounts]) => (
                    <li className="analysis-category" key={category}>
                        <details>
                            <summary><b>{categoryName(category)}</b>{" · "}
                                {t("Paid at purchase")} <span className="analysis-amount">{money(amounts.paid)}</span>{" · "}
                                {t("Share of expenses")} <span className="analysis-amount">{money(amounts.cost)}</span>
                            </summary>
                            <ul className="analysis-expenses">
                                {person.expenses.filter((expense) => expense.category === category).map((expense) => (
                                    <li key={expense.id}>
                                        <span>{expense.description || t("Expense")}</span>
                                        <span>{t("Paid at purchase")} <span className="analysis-amount">{money(expense.paid)}</span><br />
                                            {t("Share of expenses")} <span className="analysis-amount">{money(expense.cost)}</span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </details>
                    </li>
                ))}
            </ul>
        </details>
    </div>;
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
    const loanState = useJourneyLoans(journeyId);
    const loans = loanState.book?.loans ?? [];
    const debts = journeyBalance?.directPayments;
    const currencies = [...new Set([
        defaultCurrency, ...loans.map((loan) => loan.currency), ...transactions.map((item) => item.currency),
        ...(payments ?? []).map((item) => item.currency), ...(debts ?? []).map((item) => item.currency),
    ].filter(Boolean))].sort();
    const currency = currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0];
    const report = summarizeJourney({
        transactions, participants, currency, settlements: payments ?? [], directPayments: debts ?? [],
    });
    const mine = currentUserId == null ? null : report.people.find(({ id }) => id === currentUserId);
    const money = (amount) => currency ? formatMoney(amount / 100, currency) : "—";
    const canShowDebt = Array.isArray(debts) && !balanceError && !balanceLoading;
    const name = (person) => {
        const label = person.name || t(person.id == null ? "Unassigned expense" : "Former participant");
        return person.id != null && person.id === currentUserId ? `${label} · ${t("You")}` : label;
    };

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
        ? report.people.map((person) => ({ id: person.id, label: name(person), amount: person.cost, treatCount: person.treats.length }))
        : [...report.categories].map(([id, amount]) => ({
            id, label: categoryName(id), amount,
        }));

    const members = report.people.filter((person) => person.id != null || person.expenses.length
        || person.paid || person.sent || person.received || person.owes || person.due
        || person.pendingSent || person.pendingReceived);
    const byMember = new Map(members.map((person) => [person.id, loanTotals(loans, person.id, currency)]));
    const myLoans = byMember.get(mine?.id);
    const columns = ["Member", "Share of expenses", "Still owes", "Still to receive"];
    const nameForId = (id) => name(report.people.find((person) => person.id === id) ?? { id });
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
                    {currencies.length > 1 && <label className="analysis-currency">
                        <select aria-label={t("Currency")} value={currency ?? ""} onChange={(event) => setCurrency(event.target.value)} disabled={!currency}>
                            {currencies.map((code) => <option key={code}>{code}</option>)}
                        </select>
                    </label>}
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
                            <span>{t("Still owes")}<strong>{canShowDebt && mine ? money(mine.owes + (myLoans?.owes ?? 0)) : "—"}</strong></span>
                            <span>{t("Still to receive")}<strong>{canShowDebt && mine ? money(mine.due + (myLoans?.due ?? 0)) : "—"}</strong></span>
                        </div>
                    </div>
                </section>
                {loanState.error && <p role="alert">{loanState.error}{" "}
                    <button type="button" onClick={loanState.refresh}>{t("Try again")}</button>
                </p>}
                {!loanState.book && !loanState.error && <p role="status">{t("Loading loans…")}</p>}
                {balanceError && <p role="status">{t("Direct balances could not be loaded.")}</p>}
                <div className="analysis-columns">
                    <section className="analysis-panel">
                        <h3>{t("Expense breakdown")}</h3>
                        <div className="analysis-chart-tabs" role="group" aria-label={t("Expense breakdown")}>
                            <button type="button" aria-pressed={chartMode === "person"} onClick={() => setChartMode("person")}>{t("By person")}</button>
                            <button type="button" aria-pressed={chartMode === "category"} onClick={() => setChartMode("category")}>{t("By category")}</button>
                        </div>
                        <CostChart key={`${currency}-${chartMode}`} rows={rows} total={report.total} money={money} />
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
                        {members.map((person) => {
                            const loan = byMember.get(person.id);
                            return <details key={person.id ?? "unassigned"} className="analysis-member" data-owner={Boolean(person.owner)}>
                                <summary className="analysis-member-columns">
                                    <span className="analysis-member-name">
                                        <JourneyAvatar journeyId={journeyId} userId={person.id}
                                            name={name(person)} className="analysis-member-avatar" />
                                        <span><b>{name(person)}</b>{person.owner && <small>{t("Trip owner")}</small>}</span>
                                    </span>
                                    {[
                                        [person.cost, "expense"],
                                        [canShowDebt ? person.owes + loan.owes : null, "payable"],
                                        [canShowDebt ? person.due + loan.due : null, "receivable"],
                                    ].map(([amount, tone], index) => (
                                        <span key={columns[index + 1]}>
                                            <span className="analysis-cell-label">{t(columns[index + 1])} </span>
                                            <strong data-tone={tone !== "expense" && !amount ? "neutral" : tone}>
                                                {amount == null ? "—" : money(amount)}
                                            </strong>
                                        </span>
                                    ))}
                                </summary>
                                <div className="analysis-member-values">
                                    {canShowDebt && loan.owes > 0 && <div>
                                        <span>{t("Still owes")} · {t("Expense balance")} / {t("Loan balance")}</span>
                                        <strong>{money(person.owes)} / {money(loan.owes)}</strong>
                                    </div>}
                                    {canShowDebt && loan.due > 0 && <div>
                                        <span>{t("Still to receive")} · {t("Expense balance")} / {t("Loan balance")}</span>
                                        <strong>{money(person.due)} / {money(loan.due)}</strong>
                                    </div>}
                                    {cashFlow(person).map(([label, amount]) => (
                                        <div key={label}><span>{t(label)}</span><strong>{amount == null ? "—" : money(amount)}</strong></div>
                                    ))}
                                    {person.pendingSent > 0 && <div><span>{t("Outgoing payment pending")}</span><strong>{money(person.pendingSent)}</strong></div>}
                                    {person.pendingReceived > 0 && <div><span>{t("Incoming payment pending")}</span><strong>{money(person.pendingReceived)}</strong></div>}
                                </div>
                                <MemberBreakdown person={person} money={money} nameForId={nameForId} />
                                {person.expenses.length > 0 && <div className="analysis-transaction-list">
                                    <h4>{t("Expense transactions")}</h4>
                                    <ul className="analysis-expenses" tabIndex={0} aria-label={t("Expense transactions")}>
                                        {person.expenses.map((expense) => <li key={expense.id}>
                                            <span>{expense.description || t("Expense")}</span>
                                            <span>{t("Paid at purchase")} <span className="analysis-amount">{money(expense.paid)}</span><br />
                                                {t("Share of expenses")} <span className="analysis-amount">{money(expense.cost)}</span>
                                            </span>
                                        </li>)}
                                    </ul>
                                </div>}
                            </details>;
                        })}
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
