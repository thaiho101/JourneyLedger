const cents = (value) => Math.round(Number(value ?? 0) * 100);

export function summarizeJourney({ transactions, participants, settlements, directPayments, currency }) {
    const people = new Map();
    const categories = new Map();
    let total = 0;

    function person(id, name) {
        if (!people.has(id)) {
            people.set(id, { id, name, cost: 0, paid: 0, sent: 0, received: 0, owes: 0, due: 0, pendingSent: 0, pendingReceived: 0, expenses: [] });
        }
        const entry = people.get(id);
        if (name && !entry.name) entry.name = name;
        return entry;
    }

    for (const member of participants) {
        person(member.userId, [member.firstName, member.lastName].filter(Boolean).join(" ") || member.email);
    }

    for (const expense of transactions) {
        if (expense.type !== "EXPENSE" || expense.currency !== currency) continue;
        const amount = cents(expense.amount);
        const shares = expense.splits ?? [];
        const payer = expense.paidByUserId ?? null;
        const category = expense.category ?? "OTHER";
        total += amount;
        categories.set(category, (categories.get(category) ?? 0) + amount);

        const allocated = shares.length && expense.splitType !== "NONE"
            ? shares.map((share) => ({ id: share.userId, amount: cents(share.shareAmount) }))
            : [{ id: payer, amount }];
        for (const share of allocated) {
            const member = person(share.id, share.id === payer ? expense.paidByName : undefined);
            member.cost += share.amount;
            member.expenses.push({ id: expense.id, description: expense.description, amount: share.amount });
        }

        if (expense.splitType === "SELF_PAID" || shares.some((share) => share.paidAmount != null)) {
            for (const share of shares) {
                person(share.userId).paid += cents(expense.splitType === "SELF_PAID" ? share.shareAmount : share.paidAmount);
            }
        } else {
            person(payer, expense.paidByName).paid += amount;
        }
    }

    for (const payment of settlements) {
        if (payment.currency !== currency) continue;
        if (payment.status === "PENDING") {
            person(payment.fromUserId, payment.fromUserName).pendingSent += cents(payment.amount);
            person(payment.toUserId, payment.toUserName).pendingReceived += cents(payment.amount);
            continue;
        }
        if (payment.status != null && payment.status !== "CONFIRMED") continue;
        person(payment.fromUserId, payment.fromUserName).sent += cents(payment.amount);
        person(payment.toUserId, payment.toUserName).received += cents(payment.amount);
    }

    for (const debt of directPayments) {
        if (debt.currency !== currency) continue;
        person(debt.fromUserId, debt.fromUserName).owes += cents(debt.amount);
        person(debt.toUserId, debt.toUserName).due += cents(debt.amount);
    }

    return { total, people: [...people.values()], categories };
}
