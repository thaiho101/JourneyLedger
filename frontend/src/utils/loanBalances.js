export function cents(amount) {
    return Math.round(Number(amount) * 100);
}

export function loanTotals(loans, personId, currency) {
    return loans.reduce((totals, loan) => {
        if (loan.remaining == null || loan.currency !== currency) return totals;
        if (loan.borrower.id === personId) totals.owes += cents(loan.remaining);
        if (loan.lender.id === personId) totals.due += cents(loan.remaining);
        return totals;
    }, { owes: 0, due: 0 });
}

export function combineLoanBalances(debts, loans) {
    const pairs = new Map();
    const key = (from, to, currency) => `${from}:${to}:${currency}`;
    for (const debt of debts) {
        const { fromUserId, toUserId, currency } = debt;
        const id = key(fromUserId, toUserId, currency);
        pairs.set(id, { ...debt, key: id, expense: cents(debt.amount), loan: 0, expenseDebt: debt });
    }
    for (const { borrower, lender, currency, remaining } of loans) {
        if (!(remaining > 0)) continue;
        const id = key(borrower.id, lender.id, currency);
        if (!pairs.has(id)) pairs.set(id, {
            key: id, fromUserId: borrower.id, toUserId: lender.id, fromUserName: borrower.name,
            toUserName: lender.name, currency, expense: 0, loan: 0,
        });
        pairs.get(id).loan += cents(remaining);
    }
    return [...pairs.values()].map((pair) => ({ ...pair, amount: (pair.expense + pair.loan) / 100 }));
}
