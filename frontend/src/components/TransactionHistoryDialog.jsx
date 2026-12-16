import { t } from "../i18n/language";
import { formatMoney } from "../utils/money";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaHistory } from "react-icons/fa";
import { FiEdit2, FiFileText, FiTrash2 } from "react-icons/fi";
import { getTransactionHistory } from "../services/transactionService";

const historyActions = {
    CREATED: { verb: "added", Icon: FiFileText, tone: "added" },
    UPDATED: { verb: "updated", Icon: FiEdit2, tone: "updated" },
    DELETED: { verb: "deleted", Icon: FiTrash2, tone: "deleted" },
};

function amountColor(type) {
    return type === "DEPOSIT" ? "deposit-color" : type === "EXPENSE" ? "expense-color" : "";
}

function displayHistoryValue(field, value, formatDate, currency) {
    if (value == null || value === "") return "—";
    if (field === "Date") return formatDate(value);
    if (field === "Category" && value === "FOOD") return t("Food & Drinks");
    if (field === "Amount" && currency) return formatMoney(value, currency);
    if (field === "Split amounts" && currency) {
        return value.replace(/(\(#\d+\): )(-?\d+(?:\.\d+)?)(?: \(paid (-?\d+(?:\.\d+)?)\))?(?=, |$)/g,
            (_, label, share, paid) => label + formatMoney(share, currency)
                + (paid == null ? "" : ` (${t("Paid")} ${formatMoney(paid, currency)})`));
    }
    return value;
}

function HistoryEntry({ entry, formatDate, aggregate }) {
    const { action, actorName, occurredAt, previousValues, currentValues } = entry;
    const { verb, Icon, tone } = historyActions[action] ?? { verb: "changed", Icon: FaHistory, tone: "updated" };
    const snapshot = (action === "DELETED" ? previousValues : currentValues) ?? {};
    const changes = action === "UPDATED"
        ? Object.entries(snapshot).filter(([field, value]) => previousValues?.[field] !== value)
        : [];

    return (
        <li className={`transaction-history-entry transaction-history-entry--${tone}`}>
            <p className="transaction-history-event">
                <Icon aria-hidden="true" />{" "}
                <strong className="transaction-history-actor">{actorName}</strong>
                {" "}{t(verb)} {aggregate ? snapshot.Description || t("a transaction") : t("this transaction")}
            </p>
            <div className="transaction-history-meta">
                <time dateTime={occurredAt}>{formatDate(occurredAt)}</time>
                {aggregate && (
                    <span>
                        {snapshot.Amount != null && snapshot.Currency && (
                            <><strong className={amountColor(snapshot.Type)}>
                                {formatMoney(snapshot.Amount, snapshot.Currency)}
                            </strong>{" · "}</>
                        )}{t("Transaction #")}{entry.transactionId}
                    </span>
                )}
            </div>
            {changes.length > 0 && <dl className="transaction-history-changes">
                {changes.map(([field, value]) => (
                    <div key={field}>
                        <dt>{t(field)}</dt>
                        <dd className="transaction-history-before">
                            <span>{t("Before")}</span>
                            <div className={field === "Amount" ? amountColor(previousValues?.Type) : undefined}>
                                {displayHistoryValue(field, previousValues?.[field], formatDate, previousValues?.Currency)}
                            </div>
                        </dd>
                        <dd>
                            <span>{t("After")}</span>
                            <strong className={field === "Amount" ? amountColor(snapshot.Type) : undefined}>
                                {displayHistoryValue(field, value, formatDate, snapshot.Currency)}
                            </strong>
                        </dd>
                    </div>
                ))}
            </dl>}
        </li>
    );
}

export default function TransactionHistoryDialog({ journeyId, target, formatDate, onClose }) {
    const dialogRef = useRef(null);
    const [history, setHistory] = useState(null);
    const [error, setError] = useState("");
    const [before, setBefore] = useState(null);
    const aggregate = target.id == null;

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog.open) dialog.showModal();
        const controller = new AbortController();
        getTransactionHistory(journeyId, target.id, controller.signal, before)
            .then((page) => setHistory((previous) => before == null ? page : {
                ...page, entries: [...previous.entries, ...page.entries],
            }))
            .catch((failure) => {
                if (failure.name !== "AbortError") setError(failure.message);
            });
        return () => controller.abort();
    }, [journeyId, target.id, before]);

    const entries = history?.entries ?? null;
    const message = history?.deletionMessage || target.message;
    const deletion = !aggregate && entries?.find((entry) => entry.action === "DELETED");
    const snapshot = deletion?.previousValues;
    const title = deletion || history?.deletionMessage || target.deleted ? t("Deleted transaction")
        : target.missing ? t("Transaction unavailable") : t("Transaction history");

    const loadingMore = before != null && before === history?.nextBefore && !error;
    const list = entries?.length > 0 && (
        <ol className="transaction-history-list" role="list">
            {entries.map((entry) => (
                <HistoryEntry key={entry.id} entry={entry} formatDate={formatDate} aggregate={aggregate} />
            ))}
        </ol>
    );

    return createPortal(
        <dialog ref={dialogRef} className={`transaction-details-dialog transaction-history-dialog${aggregate ? " journey-transaction-history-dialog" : ""}`}
            aria-labelledby="transaction-history-title" onClose={onClose}>
            <header className="transaction-details-heading">
                <h2 id="transaction-history-title">
                    <FaHistory className="transaction-history-inline-icon" aria-hidden="true" />
                    {title}
                </h2>
                <button type="button" aria-label={t("Close history")} onClick={() => dialogRef.current.close()}>×</button>
            </header>
            {aggregate && <p className="transaction-history-scope">{t("All transactions")}</p>}
            {!aggregate && !deletion && entries?.[0]?.currentValues?.Description && (
                <p className="transaction-history-scope">{entries[0].currentValues.Description}</p>
            )}
            {snapshot && <section className="transaction-history-summary">
                <strong>{snapshot.Description || t("Transaction")} · <span className={amountColor(snapshot.Type)}>
                    {formatMoney(snapshot.Amount, snapshot.Currency)}
                </span></strong>
                <p>{t("Deleted by")}{" "}{deletion.actorName}</p>
                <p>{formatDate(deletion.occurredAt)}</p>
            </section>}
            {!snapshot && message && <p>{t(message)}</p>}
            {error && <p role="alert">{t(error)}</p>}
            {entries === null && !error && <p role="status">{t("Loading history…")}</p>}
            {entries?.length === 0 && <p>{aggregate
                ? t("No transaction history has been recorded for this journey.")
                : t("No history was recorded for this transaction.")}</p>}
            {deletion && list ? <details><summary>{t("View history")}</summary>{list}</details> : list}
            {history?.nextBefore != null && !error && (
                <button type="button" disabled={loadingMore} onClick={() => setBefore(history.nextBefore)}>
                    {loadingMore ? t("Loading…") : t("Load more")}
                </button>
            )}
        </dialog>, document.body
    );
}
