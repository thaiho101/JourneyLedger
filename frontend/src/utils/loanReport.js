import { getLocale, t } from "../i18n/language";
import { formatMoney } from "./money";

function timestamp(value) {
    if (!value) return "—";
    return new Intl.DateTimeFormat(getLocale(), {
        dateStyle: "medium", timeStyle: "long", timeZone: "UTC",
    }).format(new Date(value));
}

export const relationship = ({ borrower, lender }) => t("{borrower} borrows from {lender}", {
    borrower: borrower.name, lender: lender.name,
});

export function activity(entry) {
    return [
        `${t("Money transferred")}: ${timestamp(entry.transferredAt)}`,
        `${t("Recorded by")}: ${entry.createdBy.name} · ${timestamp(entry.createdAt)}`,
        entry.respondedBy && `${t(entry.status)}: ${entry.respondedBy.name} · ${timestamp(entry.respondedAt)}`,
        entry.note && `${t("Note")}: ${entry.note}`,
    ].filter(Boolean);
}

export function loanReportSection(loans) {
    return {
        title: t("Loans"),
        headers: ["Loan", "Amount", "Status", "Transfer and confirmation history"].map((label) => t(label)),
        rows: loans.flatMap((loan) => {
            const money = (amount) => formatMoney(amount, loan.currency);
            return [
                [relationship(loan), [
                    `${t("Principal")}: ${money(loan.principal.amount)}`,
                    `${t("Confirmed repayments")}: ${money(loan.repaid)}`,
                    `${t("Remaining loan balance")}: ${loan.remaining == null ? "—" : money(loan.remaining)}`,
                ].join("\n"), t(loan.principal.status), activity(loan.principal).join("\n")],
                ...loan.repayments.map((entry) => [
                    `${t("Repayment")} · ${loan.borrower.name} → ${loan.lender.name}`,
                    money(entry.amount), t(entry.status), activity(entry).join("\n"),
                ]),
            ];
        }),
    };
}

