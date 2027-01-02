import { loanReportSection } from "../utils/loanReport";
import { getLocale, t } from "../i18n/language";
import { FiArrowDownLeft, FiArrowLeft, FiArrowRight, FiArrowUpRight, FiCheckCircle, FiCornerUpLeft, FiFileText } from "react-icons/fi";
import BalanceAvatar from "./BalanceAvatar";
import BalanceReport from "./BalanceReport";
import { useState } from "react";
import { formatMoney } from "../utils/money";

function expenseTransfers(transaction) {
    const shares = transaction.splits ?? [];
    if (transaction.paidByUserId != null) {
        return shares.map((share) => ({
            from: share.userId, to: transaction.paidByUserId,
            cents: Math.round(Number(share.shareAmount) * 100),
        }));
    }
    if (!shares.some((share) => share.paidAmount != null)) return [];

    // Match debtors and creditors in user ID order when several people advanced money.
    const positions = [...shares].sort((first, second) => first.userId - second.userId).map((share) => ({
        id: share.userId,
        cents: Math.round(Number(share.paidAmount) * 100) - Math.round(Number(share.shareAmount) * 100),
    }));
    const debtors = positions.filter((person) => person.cents < 0);
    const creditors = positions.filter((person) => person.cents > 0);
    const transfers = [];
    let creditorIndex = 0;
    for (const debtor of debtors) {
        while (debtor.cents < 0 && creditorIndex < creditors.length) {
            const creditor = creditors[creditorIndex];
            const cents = Math.min(-debtor.cents, creditor.cents);
            transfers.push({ from: debtor.id, to: creditor.id, cents });
            debtor.cents += cents;
            creditor.cents -= cents;
            if (!creditor.cents) creditorIndex += 1;
        }
    }
    return transfers;
}

function getActivity(transactions, settlements, personId) {
    const activity = [];
    function addActivity(from, to, currency, cents, details) {
        if (from === to || (from !== personId && to !== personId)) return;
        activity.push({
            ...details, currency, cents, otherId: from === personId ? to : from,
            signed: to === personId ? cents : -cents,
        });
    }

    for (const transaction of transactions) {
        if (transaction.type !== "EXPENSE") continue;
        for (const { from, to, cents } of expenseTransfers(transaction)) {
            addActivity(from, to, transaction.currency, cents, {
                id: `expense-${transaction.id}`, date: transaction.transactionDate,
                transaction,
            });
        }
    }

    for (const settlement of settlements) {
        if (settlement.status !== "CONFIRMED") continue;
        const path = settlement.debtPath?.length ? settlement.debtPath : [settlement.fromUserId, settlement.toUserId];
        for (let index = 1; index < path.length; index += 1) {
            addActivity(path[index], path[index - 1], settlement.currency, Math.round(Number(settlement.amount) * 100), {
                id: `payment-${settlement.id}-${index}`, date: settlement.respondedAt || settlement.settledAt,
                offsetPayment: path.length > 2,
            });
        }
    }
    return activity.sort((first, second) => new Date(first.date) - new Date(second.date));
}

const money = (cents, currency) => formatMoney(cents / 100, currency);

function balanceTone(cents) {
    return cents > 0 ? "in" : cents < 0 ? "out" : "zero";
}

function PaymentSentence({ template, payer, recipient, amount, amountTone }) {
    const parts = {
        "{payer}": <span className="balance-tone-out">{payer}</span>,
        "{recipient}": <span className="balance-tone-in">{recipient}</span>,
        "{amount}": <span className={`balance-tone-${amountTone}`}>{amount}</span>,
    };
    return (
        <span className="person-balance-sentence">
            {t(template).split(/(\{(?:payer|recipient|amount)\})/g).map((part, index) => (
                <span key={index}>{parts[part] ?? part}</span>
            ))}
        </span>
    );
}

function BalanceLabel({ cents, currency, text }) {
    const DirectionIcon = cents > 0 ? FiArrowDownLeft : FiArrowUpRight;
    return (
        <strong className={`balance-with-icon balance-tone-${balanceTone(cents)}`}>
            {cents !== 0 && <DirectionIcon aria-hidden="true" />}
            {text(cents, currency, true)}
            {cents === 0 && <FiCheckCircle className="balance-settled-tick" aria-hidden="true" />}
        </strong>
    );
}

const activityTime = { format: (value) => new Date(value).toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" }) };
const activityDate = { format: (value) => new Date(value).toLocaleDateString(getLocale(), { dateStyle: "medium" }) };

function BalanceTimeline({ entries, currency, text, personName }) {
    const times = entries.map((entry) => Date.parse(entry.date));
    const start = times[0];
    const end = times.at(-1);
    const peak = entries.reduce((max, entry) => Math.max(max, Math.abs(entry.balance)), 0);
    const y = (balance) => 50 - 42 * balance / (peak || 1);
    const points = entries.map((entry, index) => ({
        x: end === start ? 160 : 5 + 310 * (times[index] - start) / (end - start),
        y: y(entry.balance),
    }));
    const segments = { in: [], out: [], zero: [] };
    for (const [index, point] of points.entries()) {
        const previous = points[index - 1] ?? { x: point.x, y: 50 };
        const before = entries[index - 1]?.balance ?? 0;
        const after = entries[index].balance;
        segments[balanceTone(before)].push(`M ${previous.x} ${previous.y} H ${point.x}`);
        const crossesZero = before * after < 0;
        if (crossesZero) {
            segments[balanceTone(before)].push(`M ${point.x} ${previous.y} V 50`);
        }
        segments[balanceTone(after || before)].push(`M ${point.x} ${crossesZero ? 50 : previous.y} V ${point.y}`);
    }

    return (
        <figure className="person-balance-timeline">
            <figcaption>
                <strong>{t("Balance over time")}</strong>
                <div>{activityTime.format(start)}{end !== start && ` – ${activityTime.format(end)}`}</div>
            </figcaption>
            <div className="person-balance-plot">
                <div className="person-balance-scale">
                    <span>{peak > 0 && `+${money(peak, currency)}`}</span>
                    <span>{money(0, currency)}</span>
                    <span>{peak > 0 && `−${money(peak, currency)}`}</span>
                </div>
                <div className="person-balance-axis">
                    <svg className="person-balance-trend" viewBox="0 0 320 100" preserveAspectRatio="none"
                        role="img" aria-label={t("Running balance. Activity below lists the exact time and balance for each point.")}>
                        <line x1="5" x2="315" y1="50" y2="50" stroke="#9aabbd" strokeDasharray="4 3" />
                        {Object.entries(segments).map(([tone, paths]) => (
                            <path key={tone} d={paths.join(" ")} fill="none" stroke={`var(--money-${tone})`}
                                strokeWidth="2" vectorEffect="non-scaling-stroke" />
                        ))}
                        {points.map((point, index) => (
                            <circle key={entries[index].id} cx={point.x} cy={point.y} r="3" fill={`var(--money-${balanceTone(entries[index].balance)})`}>
                                <title>{activityTime.format(times[index])} · {entries[index].transaction ? entries[index].transaction.description || t("Expense") : t("Repayment")} · {text(entries[index].balance, currency)}</title>
                            </circle>
                        ))}
                    </svg>
                    <div className="person-balance-dates">
                        <span>{activityDate.format(start)}</span>
                        {activityDate.format(start) !== activityDate.format(end) && <span>{activityDate.format(end)}</span>}
                    </div>
                </div>
            </div>
            <p>{t("Above 0, {person} is owed money. Below 0, {person} owes money. Each dot marks an activity.", { person: personName })}</p>
        </figure>
    );
}

function BalancePersonName({ journeyId, userId, name, tone }) {
    return (
        <span className={`balance-with-icon balance-tone-${tone}`}>
            <BalanceAvatar journeyId={journeyId} userId={userId} name={name} tone={tone} compact /> {name}
        </span>
    );
}

function reportBalance(cents, currency, text) {
    return {
        text: text(cents, currency),
        moneyTone: balanceTone(cents),
    };
}

export default function PersonBalance({ journeyId, journeyName, participants, transactions, settlements, currentUserId, onTransaction, reportTarget, loans = [], onLoans }) {
    const [selectedPerson, setSelectedPerson] = useState(null);
    const [selectedPair, setSelectedPair] = useState(null);
    const [selectedCurrency, setCurrencyFilter] = useState("");
    const personFilterLabel = t("View balances for");
    const labelBreak = personFilterLabel.lastIndexOf(" ");
    const personId = selectedPerson ?? currentUserId ?? participants[0]?.userId;
    const activity = getActivity(transactions, settlements, personId);
    const names = new Map(participants.map(({ userId, firstName, lastName, email }) => [
        userId, [firstName, lastName].filter(Boolean).join(" ") || email,
    ]));
    const personLoans = loans.filter((loan) => loan.lender.id === personId || loan.borrower.id === personId);
    const currencies = [...new Set([...activity, ...personLoans].map((entry) => entry.currency))].sort();
    const currencyFilter = currencies.length > 1 && currencies.includes(selectedCurrency) ? selectedCurrency : "";
    const groups = new Map();
    for (const entry of activity) {
        if (currencyFilter && entry.currency !== currencyFilter) continue;
        const key = `${entry.otherId}:${entry.currency}`;
        if (!groups.has(key)) groups.set(key, { ...entry, advances: 0, repayments: 0, balance: 0, entries: [] });
        const group = groups.get(key);
        group.balance += entry.signed;
        if (entry.transaction) group.advances += entry.cents;
        else group.repayments += entry.cents;
        group.entries.push({ ...entry, balance: group.balance });
    }

    const detail = groups.get(selectedPair);
    const loanReport = loanReportSection(personLoans.filter((loan) =>
        (!currencyFilter || loan.currency === currencyFilter)
        && (!detail || (detail.currency === loan.currency
            && (loan.lender.id === detail.otherId || loan.borrower.id === detail.otherId)))));
    const personName = names.get(personId) || t("Person");
    const otherName = (group) => names.get(group.otherId) || t("Former participant");
    const balanceText = (group) => (cents, currency, styled = false) => {
        if (cents === 0) return t("Settled");
        const [payer, recipient] = cents > 0 ? [otherName(group), personName] : [personName, otherName(group)];
        const amount = money(Math.abs(cents), currency);
        const template = "{payer} still owes {recipient} {amount}";
        if (!styled) return t(template, { payer, recipient, amount });
        return <PaymentSentence template={template} payer={payer} recipient={recipient}
            amount={amount} amountTone={balanceTone(cents)} />;
    };
    const activityText = (entry, group, styled = false) => {
        const [payer, recipient] = entry.signed > 0 ? [personName, otherName(group)] : [otherName(group), personName];
        if (entry.offsetPayment) return t("Debt reduced by an offset payment of {amount}", { amount: money(entry.cents, entry.currency) });
        const template = entry.transaction ? "{payer} covered {amount} for {recipient}" : "{payer} repaid {recipient} {amount}";
        const amount = money(entry.cents, entry.currency);
        if (!styled) return t(template, { payer, recipient, amount });
        return <PaymentSentence template={template} payer={payer} recipient={recipient}
            amount={amount} amountTone={balanceTone(entry.signed)} />;
    };
    const reportTitle = detail
        ? `${personName} · ${otherName(detail)} · ${detail.currency}`
        : `${t("Direct balances · {person}", { person: personName })}${currencyFilter ? ` · ${currencyFilter}` : ""}`;

    return (
        <section className="payment-history-panel person-balance">
            {!detail && <>
                <div className="balance-report-filters">
                    <label className="balance-person-filter">
                        <span className="balance-person-filter-label">
                            {labelBreak < 0 ? personFilterLabel : <>
                                {personFilterLabel.slice(0, labelBreak)}{" "}
                                <span>{personFilterLabel.slice(labelBreak + 1)}</span>
                            </>}
                        </span>
                        <select value={personId ?? ""} onChange={(event) => {
                            setSelectedPerson(Number(event.target.value));
                            setSelectedPair(null);
                            setCurrencyFilter("");
                        }}>
                            {Array.from(names, ([id, name]) => <option key={id} value={id}>{name}</option>)}
                        </select>
                    </label>
                    {currencies.length > 1 && <label className="balance-currency-filter"><span>{t("Currency")}</span>
                        <select value={currencyFilter} onChange={(event) => {
                            setCurrencyFilter(event.target.value);
                            setSelectedPair(null);
                        }}>
                            <option value="">{t("All currencies")}</option>
                            {currencies.map((currency) => <option key={currency}>{currency}</option>)}
                        </select>
                    </label>}
                </div>
                <p>{t("Direct balances with {person}, before group simplification.", { person: personName })}</p>
                {loanReport.rows.length > 0 && <button type="button" onClick={onLoans}>{t("View loans")}</button>}
            </>}
            <BalanceReport headerTarget={reportTarget} key={selectedPair ?? "all"} journeyName={journeyName} title={reportTitle}
                sections={loanReport.rows.length ? [loanReport] : []}
                headers={detail ? ["Date", "Activity", "Payment details", "Balance after activity"].map((label) => t(label))
                    : ["Person", "Advances", "Repayments", "Direct balance"].map((label) => t(label))}
                rows={detail ? detail.entries.map((entry) => [
                    new Date(entry.date).toLocaleDateString(getLocale()),
                    entry.transaction ? `#${entry.transaction.id} · ${entry.transaction.description || t("Expense")}` : t("Repayment"),
                    activityText(entry, detail),
                    reportBalance(entry.balance, entry.currency, balanceText(detail)),
                ]) : Array.from(groups.values(), (group) => [
                    otherName(group),
                    `${group.entries.filter((entry) => entry.transaction).length} · ${money(group.advances, group.currency)}`,
                    money(group.repayments, group.currency), reportBalance(group.balance, group.currency, balanceText(group)),
                ])} />
            {detail ? (
                <>
                    <button type="button" className="person-balance-back balance-with-icon" onClick={() => setSelectedPair(null)}>
                        <FiArrowLeft aria-hidden="true" /> {t("Back to member list")}
                    </button>
                    <h3 className="balance-person-pair">
                        <BalancePersonName journeyId={journeyId} userId={personId} name={personName} tone={balanceTone(detail.balance)} />
                        <span aria-hidden="true">·</span>
                        <BalancePersonName journeyId={journeyId} userId={detail.otherId} name={otherName(detail)} tone={balanceTone(-detail.balance)} />
                    </h3>
                    <BalanceLabel cents={detail.balance} currency={detail.currency} text={balanceText(detail)} />
                    <BalanceTimeline entries={detail.entries} currency={detail.currency} text={balanceText(detail)} personName={personName} />
                    <p>{detail.entries.filter((entry) => entry.transaction).length}{" "}{t("advances ·")}{" "}{money(detail.advances, detail.currency)}</p>
                    <p>{t("Repayments ·")}{" "}{money(detail.repayments, detail.currency)}</p>
                    <ol className="payment-history-list">
                        {detail.entries.map((entry) => (
                            <li key={entry.id} className="payment-history-card">
                                {entry.transaction ? (
                                    <button type="button" className="balance-with-icon" onClick={() => onTransaction(entry.transaction)}>
                                        <FiFileText aria-hidden="true" /> {entry.transaction.description || t("Expense")}
                                    </button>
                                ) : <strong className="balance-with-icon"><FiCornerUpLeft aria-hidden="true" /> {t("Repayment")}</strong>}
                                <div>{activityTime.format(new Date(entry.date))}</div>
                                <div>{activityText(entry, detail, true)}</div>
                                <div>{t("Balance after activity:")}{" "}
                                    <BalanceLabel cents={entry.balance} currency={entry.currency} text={balanceText(detail)} />
                                </div>
                            </li>
                        ))}
                    </ol>
                </>
            ) : (
                <div className="payment-history-list">
                    {groups.size === 0 && <p>{t("No advances or repayments recorded.")}</p>}
                    {Array.from(groups, ([key, group]) => (
                        <article key={key} className="payment-history-card person-balance-card">
                            <div className="person-balance-summary">
                                <BalanceAvatar journeyId={journeyId} userId={group.otherId} name={otherName(group)} tone={balanceTone(-group.balance)} compact />
                                <div className="person-balance-summary-body">
                                    <h3 className="person-balance-summary-title">
                                        <span className={`balance-tone-${balanceTone(-group.balance)}`}>
                                            {otherName(group)}
                                        </span>
                                        <span className="person-balance-currency">· {group.currency}</span>
                                    </h3>
                                    <BalanceLabel cents={group.balance} currency={group.currency} text={balanceText(group)} />
                                </div>
                            </div>
                            <button type="button" className="person-balance-activity balance-with-icon" onClick={() => setSelectedPair(key)}>
                                {t("View activity")} <FiArrowRight aria-hidden="true" />
                            </button>
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
}
