const cents = (value) => Math.round(Number(value ?? 0) * 100);

export function summarizeJourney({ transactions, participants, settlements, directPayments, currency }) {
    const people = new Map();
    const categories = new Map();
    let total = 0;

    function person(id, name) {
        if (!people.has(id)) {
            people.set(id, { id, name, cost: 0, paid: 0, sent: 0, received: 0, owes: 0, due: 0, pendingSent: 0, pendingReceived: 0, expenses: [], categories: new Map(), treats: [], advances: [], advanceIncomplete: false });
        }
        const entry = people.get(id);
        if (name && !entry.name) entry.name = name;
        return entry;
    }

    for (const member of participants) {
        person(member.userId, [member.firstName, member.lastName].filter(Boolean).join(" ") || member.email).owner = member.permission === "OWNER";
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
        const multiplePayers = shares.some((share) => share.paidAmount != null);
        const paid = expense.splitType === "SELF_PAID" || multiplePayers
            ? shares.map((share) => ({
                id: share.userId,
                amount: cents(expense.splitType === "SELF_PAID" ? share.shareAmount : share.paidAmount),
            }))
            : [{ id: payer, amount }];
        const entries = new Map();
        for (const [field, amounts] of [["cost", allocated], ["paid", paid]]) {
            for (const { id, amount: value } of amounts) {
                if (!entries.has(id)) entries.set(id, { id, cost: 0, paid: 0 });
                entries.get(id)[field] += value;
            }
        }

        const transaction = { id: expense.id, description: expense.description, category };
        const expensePeople = [...entries.values()];
        for (const entry of expensePeople) {
            if (!entry.cost && !entry.paid) continue;
            const member = person(entry.id, entry.id === payer ? expense.paidByName : undefined);
            member.cost += entry.cost;
            member.paid += entry.paid;
            member.expenses.push({ ...transaction, cost: entry.cost, paid: entry.paid });
            const totals = member.categories.get(category) ?? { cost: 0, paid: 0 };
            totals.cost += entry.cost;
            totals.paid += entry.paid;
            member.categories.set(category, totals);
        }

        if (expense.splitType === "TREAT") {
            const host = allocated[0]?.id;
            if (host != null) person(host).treats.push({ ...transaction, amount });
        }

        const lenders = expensePeople.filter(({ paid, cost }) => paid > cost);
        const borrowers = expensePeople.filter(({ paid, cost }) => cost > paid);
        const complete = expensePeople.every(({ id }) => id != null)
            && expensePeople.reduce((sum, entry) => sum + entry.paid, 0) === amount
            && expensePeople.reduce((sum, entry) => sum + entry.cost, 0) === amount;
        for (const lender of lenders) {
            const member = person(lender.id);
            if (!complete || !borrowers.length) {
                member.advanceIncomplete = true;
                continue;
            }
            const advance = lender.paid - lender.cost;
            const recipients = borrowers.length === 1
                ? [{ id: borrowers[0].id, amount: advance }]
                : lenders.length === 1
                    ? borrowers.map(({ id, cost, paid }) => ({ id, amount: cost - paid }))
                    : null;
            member.advances.push({ ...transaction, amount: advance, recipients });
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
